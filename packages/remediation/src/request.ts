import { AppError, can, writeAudit, type Role } from "@assay/auth";
import { findings, newId, notifyEvent, remediations, withTenant } from "@assay/db";
import { sendJob } from "@assay/db/queue";
import { and, desc, eq, inArray } from "drizzle-orm";
import type { PgBoss } from "pg-boss";

export type FixRequest = { id: string; findingId: string; status: "requested" | "proposed"; created: boolean };

/** A request or a drafted fix still waiting on someone: asking again returns it. */
const OPEN = ["requested", "proposed"] as const;

/**
 * Asks the remediation agent for a fix (TDD "Draft fix"). Records a `requested` remediation and an
 * audit row, then queues agent.remediate. Idempotent while one is open; T11 does the drafting.
 */
export async function requestFix(args: { boss: PgBoss; orgId: string; findingId: string; actor: { userId: string; role: Role } }): Promise<FixRequest> {
  const { boss, orgId, findingId, actor } = args;
  if (!can(actor.role, "remediation:create")) throw new AppError("forbidden", "Your role can't ask for fixes.");

  const result = await withTenant(orgId, async (tx) => {
    const [finding] = await tx.select({ id: findings.id, status: findings.status }).from(findings).where(eq(findings.id, findingId));
    if (!finding) throw new AppError("not_found", "That finding doesn't exist in this organisation.");
    if (finding.status === "resolved" || finding.status === "accepted_risk") {
      throw new AppError("finding_closed", finding.status === "resolved" ? "This finding is already resolved." : "This finding's risk was accepted, so there's nothing to fix.");
    }
    const [open] = await tx
      .select({ id: remediations.id, status: remediations.status })
      .from(remediations)
      .where(and(eq(remediations.findingId, findingId), inArray(remediations.status, [...OPEN])))
      .orderBy(desc(remediations.createdAt))
      .limit(1);
    if (open) return { id: open.id, findingId, status: open.status as FixRequest["status"], created: false };

    const id = newId();
    await tx.insert(remediations).values({ id, orgId, findingId, status: "requested", requestedBy: actor.userId });
    await writeAudit(tx, { orgId, actorUserId: actor.userId, action: "remediation.requested", targetType: "finding", targetId: findingId, details: { remediationId: id } });
    await notifyEvent(tx, { orgId, type: "remediation.updated", ids: [id] });
    return { id, findingId, status: "requested" as const, created: true };
  });

  // After the commit, so the job never sees a request that rolled back. The queue's key is the finding.
  if (result.status === "requested") await sendJob(boss, "agent.remediate", { orgId, findingId, requestedBy: actor.userId });
  return result;
}
