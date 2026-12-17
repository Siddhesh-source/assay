import { AppError, can, writeAudit, type Role } from "@assay/auth";
import { findings, notifyEvent, remediations, testRuns, integrations, withTenant, type RemediationStatus } from "@assay/db";
import { sendJob } from "@assay/db/queue";
import { and, eq, inArray } from "drizzle-orm";
import type { PgBoss } from "pg-boss";

// docs/tdd.md "Remediation flow": no fix reaches a customer repository without a person.

export type Actor = { userId: string; role: Role };
export type ReviewState = { id: string; status: RemediationStatus; prUrl: string | null };

const NOT_OPEN = "This fix isn't waiting for a decision any more.";

/**
 * Approves a drafted fix and queues the pull request. Idempotent: approving an approved fix whose
 * PR isn't open yet (say GitHub refused) queues it again; one with a PR returns it.
 */
export async function approveFix(args: { boss: PgBoss; orgId: string; remediationId: string; actor: Actor; now?: Date }): Promise<ReviewState> {
  const { boss, orgId, remediationId, actor } = args;
  if (!can(actor.role, "remediation:approve")) throw new AppError("forbidden", "Your role can't approve fixes.");
  const state = await withTenant(orgId, async (tx) => {
    const [fix] = await tx.select().from(remediations).where(eq(remediations.id, remediationId));
    if (!fix) throw new AppError("not_found", "That fix doesn't exist in this organisation.");
    if (fix.status === "approved" || fix.status === "merged") return { id: fix.id, status: fix.status, prUrl: fix.prUrl };
    if (fix.status !== "proposed") throw new AppError("fix_not_open", NOT_OPEN);
    // Only the proposed row moves: two people approving at once write one audit row.
    const moved = await tx
      .update(remediations)
      .set({ status: "approved", approvedBy: actor.userId, approvedAt: args.now ?? new Date(), reason: null })
      .where(and(eq(remediations.id, fix.id), eq(remediations.status, "proposed")))
      .returning({ id: remediations.id });
    if (moved.length === 0) throw new AppError("fix_not_open", NOT_OPEN);
    await writeAudit(tx, { orgId, actorUserId: actor.userId, action: "remediation.approved", targetType: "remediation", targetId: fix.id, details: { findingId: fix.findingId, repository: fix.repository, baseSha: fix.baseSha } });
    await notifyEvent(tx, { orgId, type: "remediation.updated", ids: [fix.id] });
    return { id: fix.id, status: "approved" as const, prUrl: null };
  });
  if (state.status === "approved" && !state.prUrl) await sendJob(boss, "remediation.open-pr", { orgId, remediationId });
  return state;
}

/** Discards a drafted fix, or one a person had to look at. The finding goes back to open. */
export async function discardFix(args: { orgId: string; remediationId: string; actor: Actor }): Promise<ReviewState> {
  const { orgId, remediationId, actor } = args;
  if (!can(actor.role, "remediation:approve")) throw new AppError("forbidden", "Your role can't discard fixes.");
  return withTenant(orgId, async (tx) => {
    const [fix] = await tx.select().from(remediations).where(eq(remediations.id, remediationId));
    if (!fix) throw new AppError("not_found", "That fix doesn't exist in this organisation.");
    if (fix.status === "rejected") return { id: fix.id, status: fix.status, prUrl: fix.prUrl };
    const moved = await tx
      .update(remediations)
      .set({ status: "rejected" })
      .where(and(eq(remediations.id, fix.id), inArray(remediations.status, ["requested", "proposed", "needs_human"])))
      .returning({ id: remediations.id });
    if (moved.length === 0) throw new AppError("fix_not_open", "An approved fix can't be discarded here; close its pull request on GitHub.");
    await tx.update(findings).set({ status: "open" }).where(and(eq(findings.id, fix.findingId), eq(findings.status, "fix_proposed")));
    await writeAudit(tx, { orgId, actorUserId: actor.userId, action: "remediation.discarded", targetType: "remediation", targetId: fix.id, details: { findingId: fix.findingId, was: fix.status } });
    await notifyEvent(tx, { orgId, type: "remediation.updated", ids: [fix.id] });
    await notifyEvent(tx, { orgId, type: "finding.changed", ids: [fix.findingId] });
    return { id: fix.id, status: "rejected" as const, prUrl: fix.prUrl };
  });
}

/**
 * A fix's pull request merged (signed GitHub webhook): mark it merged and return the integration
 * whose re-sync shows whether the finding is fixed. Idempotent; unknown branches are ignored.
 */
export async function recordMerge(orgId: string, pr: { repository: string; branch: string; url: string }): Promise<{ integrationId: string; kind: "aws" | "github" | "google" }[]> {
  return withTenant(orgId, async (tx) => {
    const merged = await tx
      .update(remediations)
      .set({ status: "merged" })
      .where(and(eq(remediations.repository, pr.repository), eq(remediations.branch, pr.branch), eq(remediations.status, "approved")))
      .returning({ id: remediations.id, findingId: remediations.findingId });
    const resync: { integrationId: string; kind: "aws" | "github" | "google" }[] = [];
    for (const m of merged) {
      await writeAudit(tx, { orgId, actorUserId: null, action: "remediation.merged", targetType: "remediation", targetId: m.id, details: { url: pr.url } });
      await notifyEvent(tx, { orgId, type: "remediation.updated", ids: [m.id] });
      const [owner] = await tx
        .select({ integrationId: integrations.id, kind: integrations.kind })
        .from(findings)
        .innerJoin(testRuns, eq(testRuns.id, findings.lastSeenRun))
        .innerJoin(integrations, eq(integrations.id, testRuns.integrationId))
        .where(eq(findings.id, m.findingId));
      if (owner && !resync.some((r) => r.integrationId === owner.integrationId)) resync.push(owner);
    }
    return resync;
  });
}
