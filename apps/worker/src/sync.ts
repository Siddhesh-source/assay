import { integrations, newId, withTenant } from "@assay/db";
import { sendJob } from "@assay/db/queue";
import type { ObjectStorage } from "@assay/ledger";
import { and, eq } from "drizzle-orm";
import type { PgBoss } from "pg-boss";

export type SyncJob = { orgId: string; integrationId: string };
export type SyncResult = { skipped: string } | { snapshotId: string; unreadable: number };

/** Snapshots are stored under the org's prefix, like evidence, so a key can't cross tenants. */
export const snapshotKey = (orgId: string, snapshotId: string) => `org/${orgId}/snapshots/${snapshotId}.json`;

/** The integration a sync job names, if it is of this kind; read through withTenant. */
export async function loadIntegration(job: SyncJob, kind: "aws" | "github" | "google") {
  const [row] = await withTenant(job.orgId, (tx) =>
    tx
      .select()
      .from(integrations)
      .where(and(eq(integrations.id, job.integrationId), eq(integrations.kind, kind))),
  );
  return row;
}

/** Stores the snapshot, stamps the sync time and hands the snapshot to test.run. */
export async function finishSync(deps: { boss: PgBoss; storage: ObjectStorage }, job: SyncJob, snapshot: { unreadable: unknown[] }, now: Date): Promise<SyncResult> {
  const snapshotId = newId();
  await deps.storage.putIfAbsent(snapshotKey(job.orgId, snapshotId), Buffer.from(JSON.stringify(snapshot)));
  await withTenant(job.orgId, (tx) => tx.update(integrations).set({ lastSyncedAt: now }).where(eq(integrations.id, job.integrationId)));
  await sendJob(deps.boss, "test.run", { ...job, snapshotId });
  return { snapshotId, unreadable: snapshot.unreadable.length };
}

/** Marks an integration we can no longer reach, so the sweep stops retrying it every hour. */
export async function markUnreachable(job: SyncJob) {
  await withTenant(job.orgId, (tx) => tx.update(integrations).set({ status: "error" }).where(eq(integrations.id, job.integrationId)));
}
