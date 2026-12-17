import { assumeForSync, type AwsCredentials, type AwsSnapshot, type AwsSts } from "@assay/connectors";
import type { ObjectStorage } from "@assay/ledger";
import type { PgBoss } from "pg-boss";
import { z } from "zod";
import { finishSync, loadIntegration, type SyncJob, type SyncResult } from "./sync";

export { snapshotKey, type SyncResult } from "./sync";

export type SyncDeps = {
  boss: PgBoss;
  storage: ObjectStorage;
  sts: AwsSts;
  snapshotAws: (input: { accountId: string; credentials: AwsCredentials; now: Date }) => Promise<AwsSnapshot>;
  now?: () => Date;
};

const AwsTarget = z.object({ roleArn: z.string().startsWith("arn:aws:iam::"), externalId: z.string().min(32) });

/**
 * sync.aws: assume the customer's role for 15 minutes, read the account, store the snapshot and
 * hand it to test.run. Reads only; the only rows written are our own integration's sync time.
 */
export async function syncAws(deps: SyncDeps, job: SyncJob): Promise<SyncResult> {
  const now = deps.now?.() ?? new Date();
  const integration = await loadIntegration(job, "aws");
  if (!integration || integration.status !== "active") return { skipped: integration ? `status ${integration.status}` : "not found" };

  const target = AwsTarget.parse(integration.config);
  const credentials = await assumeForSync(deps.sts, target);
  const snapshot = await deps.snapshotAws({ accountId: integration.externalRef, credentials, now });
  return finishSync(deps, job, snapshot, now);
}
