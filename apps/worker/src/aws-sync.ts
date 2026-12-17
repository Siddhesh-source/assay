import { assumeForSync, type AwsCredentials, type AwsSnapshot, type AwsSts } from "@assay/connectors";
import { integrations, newId, withTenant } from "@assay/db";
import { sendJob } from "@assay/db/queue";
import type { ObjectStorage } from "@assay/ledger";
import { and, eq } from "drizzle-orm";
import type { PgBoss } from "pg-boss";
import { z } from "zod";

export type SyncDeps = {
  boss: PgBoss;
  storage: ObjectStorage;
  sts: AwsSts;
  snapshotAws: (input: { accountId: string; credentials: AwsCredentials; now: Date }) => Promise<AwsSnapshot>;
  now?: () => Date;
};

const AwsTarget = z.object({ roleArn: z.string().startsWith("arn:aws:iam::"), externalId: z.string().min(32) });

/** Snapshots are stored under the org's prefix, like evidence, so a key can't cross tenants. */
export const snapshotKey = (orgId: string, snapshotId: string) => `org/${orgId}/snapshots/${snapshotId}.json`;

/**
 * sync.aws: assume the customer's role for 15 minutes, read the account, store the snapshot and
 * hand it to test.run. Reads only; the only rows written are our own integration's sync time.
 */
export type SyncResult = { skipped: string } | { snapshotId: string; unreadable: number };

export async function syncAws(deps: SyncDeps, job: { orgId: string; integrationId: string }): Promise<SyncResult> {
  const now = deps.now?.() ?? new Date();
  const integration = await withTenant(job.orgId, async (tx) => {
    const [row] = await tx
      .select()
      .from(integrations)
      .where(and(eq(integrations.id, job.integrationId), eq(integrations.kind, "aws")));
    return row;
  });
  if (!integration || integration.status !== "active") return { skipped: integration ? `status ${integration.status}` : "not found" };

  const target = AwsTarget.parse(integration.config);
  const credentials = await assumeForSync(deps.sts, target);
  const snapshot = await deps.snapshotAws({ accountId: integration.externalRef, credentials, now });

  const snapshotId = newId();
  await deps.storage.putIfAbsent(snapshotKey(job.orgId, snapshotId), Buffer.from(JSON.stringify(snapshot)));
  await withTenant(job.orgId, (tx) => tx.update(integrations).set({ lastSyncedAt: now }).where(eq(integrations.id, job.integrationId)));
  await sendJob(deps.boss, "test.run", { ...job, snapshotId });
  return { snapshotId, unreadable: snapshot.unreadable.length };
}
