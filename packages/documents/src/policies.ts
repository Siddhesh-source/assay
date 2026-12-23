import { citedIds, confirmMarkers, PolicyCitation, PolicySection, policyByKey } from "@assay/ai/policies";
import { AppError, can, writeAudit, type Role } from "@assay/auth";
import { documents, newId, notifyEvent, orgProfiles, policyAcceptances, withTenant, type DocumentStatus } from "@assay/db";
import { sendJob } from "@assay/db/queue";
import { and, desc, eq } from "drizzle-orm";
import type { PgBoss } from "pg-boss";
import { z } from "zod";

type Actor = { userId: string; role: Role };

export const ProfileInput = z.object({
  headcount: z.number().int().min(1).max(100_000).nullable(),
  stack: z.array(z.string().trim().min(1).max(40)).max(20),
});
export type ProfileInput = z.infer<typeof ProfileInput>;

/** The owner's facts about the company, which the policy agent may cite. */
export async function updateProfile(args: { orgId: string; actor: Actor; profile: ProfileInput }): Promise<void> {
  const { orgId, actor } = args;
  if (!can(actor.role, "org:update")) throw new AppError("forbidden", "Your role can't change the company profile.");
  const stack = [...new Map(args.profile.stack.map((s) => [s.toLowerCase(), s])).values()];
  await withTenant(orgId, async (tx) => {
    const values = { headcount: args.profile.headcount, stack, updatedBy: actor.userId, updatedAt: new Date() };
    await tx.insert(orgProfiles).values({ orgId, ...values }).onConflictDoUpdate({ target: orgProfiles.orgId, set: values });
    await writeAudit(tx, { orgId, actorUserId: actor.userId, action: "profile.updated", targetType: "org", targetId: orgId, details: { headcount: values.headcount, stack } });
  });
}

function templateOf(key: string) {
  const template = policyByKey(key);
  if (!template) throw new AppError("not_found", "That policy isn't one Assay drafts.");
  return template;
}

const latestOf = (tx: Parameters<Parameters<typeof withTenant>[1]>[0], key: string) =>
  tx
    .select()
    .from(documents)
    .where(and(eq(documents.kind, "policy"), eq(documents.policyKey, key)))
    .orderBy(desc(documents.version))
    .limit(1)
    .then((rows) => rows[0]);

export type PolicyRef = { id: string; version: number; status: DocumentStatus; created: boolean };

/** "Draft with AI": a new drafting version, then the agent. Idempotent while one is drafting. */
export async function requestPolicyDraft(args: { boss: PgBoss; orgId: string; policyKey: string; actor: Actor }): Promise<PolicyRef> {
  const { boss, orgId, actor } = args;
  if (!can(actor.role, "document:create")) throw new AppError("forbidden", "Your role can't draft policies.");
  const template = templateOf(args.policyKey);
  const result = await withTenant(orgId, async (tx) => {
    const latest = await latestOf(tx, template.key);
    if (latest?.status === "drafting") return { id: latest.id, version: latest.version, status: latest.status, created: false };
    const id = newId();
    const version = (latest?.version ?? 0) + 1;
    await tx.insert(documents).values({ id, orgId, kind: "policy", policyKey: template.key, title: template.title, version, body: "", status: "drafting", author: "agent", createdBy: actor.userId });
    await writeAudit(tx, { orgId, actorUserId: actor.userId, action: "policy.draft_requested", targetType: "policy", targetId: template.key, details: { documentId: id, version } });
    await notifyEvent(tx, { orgId, type: "policy.updated", ids: [id] });
    return { id, version, status: "drafting" as const, created: true };
  });
  // After the commit, so the job never sees a version that rolled back.
  if (result.created) await sendJob(boss, "agent.policy", { orgId, documentId: result.id });
  return result;
}

export const SaveVersionInput = z.object({
  /** The version this edit started from: saving fails if someone saved a newer one meanwhile. */
  basedOn: z.number().int().min(0),
  sections: z.array(PolicySection).min(1).max(12),
});
export type SaveVersionInput = z.infer<typeof SaveVersionInput>;

/** A person's edit, saved as a new draft version that keeps the evidence list it was written against. */
export async function savePolicyVersion(args: { orgId: string; policyKey: string; actor: Actor; input: SaveVersionInput }): Promise<PolicyRef> {
  const { orgId, actor, input } = args;
  if (!can(actor.role, "document:create")) throw new AppError("forbidden", "Your role can't edit policies.");
  const template = templateOf(args.policyKey);
  return withTenant(orgId, async (tx) => {
    const latest = await latestOf(tx, template.key);
    if ((latest?.version ?? 0) !== input.basedOn) throw new AppError("version_conflict", "Someone saved a newer version while you were editing. Reload to see it, then reapply your changes.");
    if (latest?.status === "drafting") throw new AppError("version_conflict", "The agent is still drafting a new version. Wait for it, then edit that.");
    // A failed version carries no evidence: edits then start from the last good one.
    const source = latest?.status === "failed" ? undefined : latest;
    const citations = z.array(PolicyCitation).catch([]).parse(source?.citations ?? []);
    const known = new Set(citations.map((c) => c.id));
    const unknown = [...new Set(input.sections.flatMap((s) => citedIds(s.body_md)).filter((id) => !known.has(id)))];
    if (unknown.length) throw new AppError("invalid_input", `${unknown.join(", ")} isn't in this policy's evidence list. Cite only the listed evidence.`);
    const id = newId();
    const version = (latest?.version ?? 0) + 1;
    await tx.insert(documents).values({
      id,
      orgId,
      kind: "policy",
      policyKey: template.key,
      title: template.title,
      version,
      body: input.sections.map((s) => `## ${s.heading}\n\n${s.body_md}`).join("\n\n"),
      status: "draft",
      author: "human",
      createdBy: actor.userId,
      sections: input.sections,
      citations,
      openQuestions: confirmMarkers(input.sections),
    });
    await writeAudit(tx, { orgId, actorUserId: actor.userId, action: "policy.edited", targetType: "policy", targetId: template.key, details: { documentId: id, version, basedOn: input.basedOn } });
    await notifyEvent(tx, { orgId, type: "policy.updated", ids: [id] });
    return { id, version, status: "draft" as const, created: true };
  });
}

/** Only a person approves a policy (docs/scope.md), and only the latest draft with nothing left to confirm. */
export async function approvePolicy(args: { orgId: string; policyKey: string; version: number; actor: Actor }): Promise<PolicyRef> {
  const { orgId, actor } = args;
  if (!can(actor.role, "document:approve")) throw new AppError("forbidden", "Your role can't approve policies.");
  const template = templateOf(args.policyKey);
  return withTenant(orgId, async (tx) => {
    const latest = await latestOf(tx, template.key);
    if (!latest || latest.version !== args.version) throw new AppError("version_conflict", "That isn't the latest version any more. Review the latest one before approving.");
    if (latest.status === "approved") return { id: latest.id, version: latest.version, status: latest.status, created: false };
    if (latest.status !== "draft") throw new AppError("policy_not_ready", latest.status === "drafting" ? "The agent is still drafting this version." : "This version has no draft to approve.");
    const sections = z.array(PolicySection).catch([]).parse(latest.sections);
    const open = confirmMarkers(sections);
    if (open.length) throw new AppError("policy_not_ready", `Answer the ${open.length === 1 ? "open question" : `${open.length} open questions`} in the text before approving.`);
    await tx.update(documents).set({ status: "approved", approvedBy: actor.userId, approvedAt: new Date() }).where(and(eq(documents.id, latest.id), eq(documents.status, "draft")));
    await writeAudit(tx, { orgId, actorUserId: actor.userId, action: "policy.approved", targetType: "policy", targetId: template.key, details: { documentId: latest.id, version: latest.version } });
    await notifyEvent(tx, { orgId, type: "policy.updated", ids: [latest.id] });
    return { id: latest.id, version: latest.version, status: "approved" as const, created: true };
  });
}

/**
 * A person accepts the policy in force. Only the current approved version counts, so approving a new
 * one asks everyone again. Accepting twice changes nothing.
 */
export async function acceptPolicy(args: { orgId: string; policyKey: string; version: number; actor: Actor }): Promise<{ version: number; created: boolean }> {
  const { orgId, actor, version } = args;
  if (!can(actor.role, "policy:accept")) throw new AppError("forbidden", "Your role doesn't accept policies.");
  const template = templateOf(args.policyKey);
  return withTenant(orgId, async (tx) => {
    const [current] = await tx
      .select({ id: documents.id, version: documents.version })
      .from(documents)
      .where(and(eq(documents.kind, "policy"), eq(documents.policyKey, template.key), eq(documents.status, "approved")))
      .orderBy(desc(documents.version))
      .limit(1);
    if (!current) throw new AppError("policy_not_ready", "This policy hasn't been approved yet.");
    if (current.version !== version) throw new AppError("version_conflict", `Version ${current.version} is the one in force. Read it, then accept that.`);
    const added = await tx.insert(policyAcceptances).values({ id: newId(), orgId, documentId: current.id, userId: actor.userId }).onConflictDoNothing().returning({ id: policyAcceptances.id });
    if (added.length === 0) return { version, created: false };
    await writeAudit(tx, { orgId, actorUserId: actor.userId, action: "policy.accepted", targetType: "policy", targetId: template.key, details: { documentId: current.id, version } });
    await notifyEvent(tx, { orgId, type: "policy.updated", ids: [current.id] });
    return { version, created: true };
  });
}
