import { appJwt, GitHubConfig, GitHubError, installationToken, snapshotGitHub, type Fetch } from "@assay/connectors";
import type { ObjectStorage } from "@assay/ledger";
import type { PgBoss } from "pg-boss";
import { finishSync, loadIntegration, markUnreachable, type SyncJob, type SyncResult } from "./sync";

export type GitHubAppKey = { appId: string; privateKey: string };

export type GitHubSyncDeps = {
  boss: PgBoss;
  storage: ObjectStorage;
  github: GitHubAppKey | null;
  fetch?: Fetch;
  now?: () => Date;
};

/**
 * sync.github: mint a one-hour installation token from our app key, read the installation's org
 * and repositories, then hand the snapshot to test.run. The token is never stored or logged.
 */
export async function syncGitHub(deps: GitHubSyncDeps, job: SyncJob): Promise<SyncResult> {
  if (!deps.github) throw new Error("The GitHub App isn't configured on this worker (GITHUB_APP_ID, GITHUB_APP_PRIVATE_KEY).");
  const now = deps.now?.() ?? new Date();
  const fetchFn = deps.fetch ?? fetch;
  const integration = await loadIntegration(job, "github");
  if (!integration || integration.status !== "active") return { skipped: integration ? `status ${integration.status}` : "not found" };

  const config = GitHubConfig.parse(integration.config);
  let token: string;
  try {
    token = await installationToken(fetchFn, appJwt(deps.github.appId, deps.github.privateKey, now), Number(integration.externalRef));
  } catch (error) {
    // The installation is gone and we missed the webhook: stop retrying it hourly.
    if (error instanceof GitHubError && error.status === 404) {
      await markUnreachable(job);
      return { skipped: "installation not found" };
    }
    throw error;
  }
  const snapshot = await snapshotGitHub({ fetch: fetchFn, token, account: { login: config.accountLogin, type: config.accountType }, now });
  return finishSync(deps, job, snapshot, now);
}
