import { chainHeadMessage, connectedMessage, deliver, digestMessage, driftMessage, localClock, reportRequestMessage, type AlertDeps, type AlertFinding, type Delivery } from "@assay/alerts";
import { FAILING_HEADLINES } from "@assay/controls";
import { chainHeads, documents, findings, listOrgIds, memberships, orgs, policyAcceptances, reportRequests, slackChannels, withTenant, type Tx } from "@assay/db";
import { sendJob, type Payload } from "@assay/db/queue";
import { and, desc, eq, inArray, isNull, ne, or, sql } from "drizzle-orm";
import type { PgBoss } from "pg-boss";
import { TITLES } from "./policy";

export type NotifyDeps = { alerts: AlertDeps & { appUrl: string | null } };

const readOrg = async (tx: Tx, deps: NotifyDeps, orgId: string) => {
  const [org] = await tx.select({ name: orgs.name, slug: orgs.slug }).from(orgs).where(eq(orgs.id, orgId));
  if (!org) throw new Error("That org doesn't exist.");
  return { name: org.name, base: deps.alerts.appUrl ? new URL(`/${org.slug}`, deps.alerts.appUrl).toString() : null };
};

async function readFindings(tx: Tx, ids: string[]): Promise<AlertFinding[]> {
  if (ids.length === 0) return [];
  const rows = await tx
    .select({ id: findings.id, testId: findings.testId, resourceRef: findings.resourceRef, severity: findings.severity, status: findings.status })
    .from(findings)
    .where(inArray(findings.id, ids));
  return rows.map((f) => ({ ...f, title: (f.status === "resolved" ? TITLES.get(f.testId) : FAILING_HEADLINES[f.testId]) ?? "" }));
}

/** notify.drift: findings that opened or were resolved, as they stand now. */
export async function notifyDrift(deps: NotifyDeps, job: Payload<"notify.drift">): Promise<Delivery> {
  const text = await withTenant(job.orgId, async (tx) => driftMessage((await readOrg(tx, deps, job.orgId)).base, await readFindings(tx, job.findingIds)));
  return text ? deliver(deps.alerts, job.orgId, text) : { sent: false, reason: "nothing to say" };
}

/** Members (auditors aren't staff) who haven't accepted the current version of every approved policy. */
async function countPoliciesPending(tx: Tx, orgId: string): Promise<number> {
  const current = tx
    .selectDistinctOn([documents.policyKey], { id: documents.id })
    .from(documents)
    .where(and(eq(documents.orgId, orgId), eq(documents.kind, "policy"), eq(documents.status, "approved")))
    .orderBy(documents.policyKey, desc(documents.version));
  const policyIds = (await current).map((d) => d.id);
  if (policyIds.length === 0) return 0;
  const people = await tx
    .select({ userId: memberships.userId, accepted: sql<number>`count(${policyAcceptances.id})::int` })
    .from(memberships)
    .leftJoin(policyAcceptances, and(eq(policyAcceptances.userId, memberships.userId), inArray(policyAcceptances.documentId, policyIds)))
    .where(and(eq(memberships.orgId, orgId), ne(memberships.role, "auditor")))
    .groupBy(memberships.userId);
  return people.filter((p) => p.accepted < policyIds.length).length;
}

/** notify.digest: what is still open, and the policy nudge. A quiet week still says so. */
export async function notifyDigest(deps: NotifyDeps, job: Payload<"notify.digest">): Promise<Delivery> {
  const text = await withTenant(job.orgId, async (tx) => {
    const org = await readOrg(tx, deps, job.orgId);
    const open = (await readFindings(tx, job.findingIds)).filter((f) => f.status === "open" || f.status === "fix_proposed");
    return digestMessage(org.base, org.name, { open, policiesPending: await countPoliciesPending(tx, job.orgId) });
  });
  return deliver(deps.alerts, job.orgId, text);
}

export async function notifyOther(deps: NotifyDeps, job: Payload<"notify.event">): Promise<Delivery> {
  const { orgId } = job;
  const text = await withTenant(orgId, async (tx) => {
    const org = await readOrg(tx, deps, orgId);
    if (job.kind === "connected") return connectedMessage(org.base, org.name);
    if (job.kind === "chain-head") {
      const [head] = await tx.select().from(chainHeads).where(and(eq(chainHeads.orgId, orgId), eq(chainHeads.date, job.ref)));
      return head ? chainHeadMessage({ date: head.date, seq: head.seq.toString(), hash: head.hash.toString("hex") }) : null;
    }
    const [request] = await tx.select().from(reportRequests).where(eq(reportRequests.id, job.ref));
    return request ? reportRequestMessage(org.base, request) : null;
  });
  return text ? deliver(deps.alerts, orgId, text) : { sent: false, reason: "nothing to say" };
}

/**
 * digest.sweep: one notify.digest per org once its own Monday reaches 09:00. The day is claimed in
 * the transaction that queues the job, so two sweeps send one digest, and a worker that was down at
 * 09:00 still sends it later that day.
 */
export async function sweepDigests(boss: PgBoss, now: Date): Promise<{ queued: number }> {
  let queued = 0;
  for (const orgId of await listOrgIds()) {
    await withTenant(orgId, async (tx) => {
      const [channel] = await tx.select().from(slackChannels).where(eq(slackChannels.orgId, orgId));
      if (!channel || channel.status === "error") return;
      const { date, weekday, hour } = localClock(now, channel.timezone);
      if (weekday !== 1 || hour < 9) return;
      const claimed = await tx
        .update(slackChannels)
        .set({ lastDigestOn: date })
        .where(and(eq(slackChannels.id, channel.id), or(isNull(slackChannels.lastDigestOn), ne(slackChannels.lastDigestOn, date))))
        .returning({ id: slackChannels.id });
      if (claimed.length === 0) return;
      const open = await tx.select({ id: findings.id }).from(findings).where(and(eq(findings.orgId, orgId), inArray(findings.status, ["open", "fix_proposed"])));
      await sendJob(boss, "notify.digest", { orgId, findingIds: open.map((f) => f.id) });
      queued++;
    });
  }
  return { queued };
}
