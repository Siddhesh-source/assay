import { GoogleConfig, GoogleGrantRevokedError, openSecret, refreshGoogleToken, snapshotGoogle, type Fetch, type KeyService } from "@assay/connectors";
import type { ObjectStorage } from "@assay/ledger";
import type { PgBoss } from "pg-boss";
import { finishSync, loadIntegration, markUnreachable, type SyncJob, type SyncResult } from "./sync";

export type GoogleSyncDeps = {
  boss: PgBoss;
  storage: ObjectStorage;
  keys: KeyService | null;
  google: { clientId: string; clientSecret: string } | null;
  fetch?: Fetch;
  now?: () => Date;
};

/**
 * sync.google: open the sealed refresh token (KMS logs the decrypt with this org), get a one-hour
 * access token, read the directory and hand the snapshot to test.run.
 */
export async function syncGoogle(deps: GoogleSyncDeps, job: SyncJob): Promise<SyncResult> {
  if (!deps.google || !deps.keys) throw new Error("Google Workspace isn't configured on this worker (ASSAY_GOOGLE_WORKSPACE_*, ASSAY_KMS_KEY_ID).");
  const now = deps.now?.() ?? new Date();
  const fetchFn = deps.fetch ?? fetch;
  const integration = await loadIntegration(job, "google");
  if (!integration || integration.status !== "active") return { skipped: integration ? `status ${integration.status}` : "not found" };
  if (!integration.wrappedSecret) throw new Error("This Google Workspace integration has no stored token.");

  const config = GoogleConfig.parse(integration.config);
  const refreshToken = await openSecret(deps.keys, integration.wrappedSecret, { orgId: job.orgId, integrationId: job.integrationId });
  let accessToken: string;
  try {
    accessToken = await refreshGoogleToken(fetchFn, deps.google, refreshToken);
  } catch (error) {
    // Access was revoked in Google: the customer has to reconnect; retrying won't help.
    if (error instanceof GoogleGrantRevokedError) {
      await markUnreachable(job);
      return { skipped: "grant revoked" };
    }
    throw error;
  }
  const snapshot = await snapshotGoogle({ fetch: fetchFn, accessToken, orgId: job.orgId, customerId: config.customerId, departed: config.departed ?? null, now });
  return finishSync(deps, job, snapshot, now);
}
