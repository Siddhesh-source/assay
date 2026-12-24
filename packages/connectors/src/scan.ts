import { AppError, can, writeAudit, type Actor } from "@assay/auth";
import { integrations, withTenant } from "@assay/db";
import { sendJob } from "@assay/db/queue";
import { eq } from "drizzle-orm";
import { z } from "zod";

type Boss = Parameters<typeof sendJob>[0];

/** TDD "API design": at most one scan of a system every two minutes. */
export const SCAN_EVERY_MS = 2 * 60_000;

/**
 * Queues a read of one connected system and its tests now, instead of at the next hourly sweep.
 * A scan already waiting is not doubled: jobId is then null, and that scan will do the work.
 */
export async function requestScan(input: { boss: Boss; actor: Actor; orgId: string; integrationId: string; now?: Date }): Promise<{ jobId: string | null }> {
  if (!can(input.actor.role, "integration:sync")) throw new AppError("forbidden", "Your role can't run a scan.");
  const notFound = new AppError("not_found", "That integration doesn't exist.");
  if (!z.uuid().safeParse(input.integrationId).success) throw notFound;
  const [row] = await withTenant(input.orgId, (tx) => tx.select().from(integrations).where(eq(integrations.id, input.integrationId)));
  if (!row) throw notFound;
  if (row.status !== "active") throw new AppError("integration_unverified", "Finish connecting this system before running a scan.");
  const now = input.now ?? new Date();
  if (row.lastSyncedAt && now.getTime() - row.lastSyncedAt.getTime() < SCAN_EVERY_MS) {
    throw new AppError("rate_limited", "This was scanned less than two minutes ago. Try again shortly.");
  }

  const jobId = await sendJob(input.boss, `sync.${row.kind}`, { orgId: input.orgId, integrationId: row.id });
  if (jobId) {
    await withTenant(input.orgId, (tx) =>
      writeAudit(tx, { orgId: input.orgId, actorUserId: input.actor.userId, action: "integration.scan_requested", targetType: "integration", targetId: row.id, details: { kind: row.kind } }),
    );
  }
  return { jobId };
}
