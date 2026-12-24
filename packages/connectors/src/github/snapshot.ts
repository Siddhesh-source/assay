import { GitHubError, gh, paginate, type Fetch } from "./client";
import { GitHubSnapshot, type GitHubRepo } from "./snapshot-schema";

/** GH-04 looks back this far. */
export const MERGED_PR_WINDOW_DAYS = 90;
/** Bounds the review calls per repo; a busier repo is marked truncated. */
const MAX_PULLS_PER_REPO = 200;

type Unreadable = GitHubSnapshot["unreadable"];

/** A read that GitHub may refuse for lack of permission: recorded, not guessed. */
async function optional<T>(scope: string, unreadable: Unreadable, read: () => Promise<T>): Promise<T | null> {
  try {
    return await read();
  } catch (error) {
    if (error instanceof GitHubError && (error.status === 403 || error.status === 422)) {
      unreadable.push({ scope, status: error.status });
      return null;
    }
    throw error;
  }
}

type RawRepo = { full_name: string; archived: boolean; private: boolean; default_branch: string };
type RepoSettings = { security_and_analysis?: { secret_scanning?: { status?: string } } | null };
type RawRule = { type: string; parameters?: { required_approving_review_count?: number } };
type RawPull = { number: number; user: { login: string } | null; merged_at: string | null; updated_at: string };

async function readRepo(fetchFn: Fetch, token: string, repo: RawRepo, since: Date, unreadable: Unreadable): Promise<GitHubRepo> {
  const base = `/repos/${repo.full_name}`;
  const branch = encodeURIComponent(repo.default_branch);

  const protection = await optional(`${repo.full_name}:protection`, unreadable, async () => {
    const res = await gh(fetchFn, token, `${base}/branches/${branch}/protection`, { answers: [404] });
    if (res.status === 404) return null;
    const p = res.body as { required_pull_request_reviews?: { required_approving_review_count?: number }; allow_force_pushes?: { enabled?: boolean } };
    return { requiredApprovals: p.required_pull_request_reviews?.required_approving_review_count ?? 0, allowsForcePushes: p.allow_force_pushes?.enabled ?? false };
  });

  // GitHub refuses this for private repositories on free plans; the rest of the sync still counts.
  const rules =
    (await optional(`${repo.full_name}:rules`, unreadable, () => paginate<RawRule>(fetchFn, token, `${base}/rules/branches/${branch}?per_page=100`, (b) => b as RawRule[]))) ?? [];
  const approvals = rules.filter((r) => r.type === "pull_request").map((r) => r.parameters?.required_approving_review_count ?? 0);

  const dependabotAlerts = await optional(`${repo.full_name}:vulnerability-alerts`, unreadable, async () => {
    const res = await gh(fetchFn, token, `${base}/vulnerability-alerts`, { answers: [404] });
    return res.status === 204;
  });
  const openCriticalAlerts = dependabotAlerts
    ? await optional(`${repo.full_name}:dependabot-alerts`, unreadable, () =>
        paginate(fetchFn, token, `${base}/dependabot/alerts?state=open&severity=critical&per_page=100`, (b) =>
          (b as { number: number; created_at: string }[]).map((a) => ({ number: a.number, createdAt: a.created_at })),
        ),
      )
    : null;

  // Closed PRs newest-updated first; stop once they're older than the window.
  const pulls = await paginate<RawPull>(
    fetchFn,
    token,
    `${base}/pulls?state=closed&sort=updated&direction=desc&per_page=100`,
    (b) => b as RawPull[],
    (p) => new Date(p.updated_at) < since,
  );
  const merged = pulls.filter((p) => p.merged_at && new Date(p.merged_at) >= since);
  const items = [];
  for (const p of merged.slice(0, MAX_PULLS_PER_REPO)) {
    const reviews = await paginate(fetchFn, token, `${base}/pulls/${p.number}/reviews?per_page=100`, (b) => b as { state: string; user: { login: string } | null }[]);
    const approvedBy = [...new Set(reviews.filter((r) => r.state === "APPROVED" && r.user).map((r) => r.user?.login ?? ""))].sort();
    items.push({ number: p.number, author: p.user?.login ?? "ghost", mergedAt: new Date(p.merged_at ?? "").toISOString(), approvedBy });
  }

  // Only the repository's own page has this: the installation's list leaves it out.
  const settings = await optional(`${repo.full_name}:settings`, unreadable, () => gh(fetchFn, token, base));
  const scanning = (settings?.body as RepoSettings | undefined)?.security_and_analysis?.secret_scanning?.status;
  return {
    fullName: repo.full_name,
    archived: repo.archived,
    private: repo.private,
    defaultBranch: repo.default_branch,
    protection,
    rules: { requiredApprovals: approvals.length > 0 ? Math.max(...approvals) : null, blocksForcePushes: rules.some((r) => r.type === "non_fast_forward") },
    dependabotAlerts,
    openCriticalAlerts,
    secretScanning: scanning === "enabled" || scanning === "disabled" ? scanning : null,
    mergedPulls: { since: since.toISOString(), truncated: merged.length > MAX_PULLS_PER_REPO, items },
  };
}

/** A pure read of an installation's org and repositories. Never writes; never decides. */
export async function snapshotGitHub(input: { fetch: Fetch; token: string; account: GitHubSnapshot["account"]; now: Date }): Promise<GitHubSnapshot> {
  const { fetch: fetchFn, token, account, now } = input;
  const unreadable: Unreadable = [];
  const since = new Date(now.getTime() - MERGED_PR_WINDOW_DAYS * 86_400_000);

  let org: GitHubSnapshot["org"] = null;
  if (account.type === "Organization") {
    const settings = await optional("org", unreadable, () => gh(fetchFn, token, `/orgs/${account.login}`));
    const required = (settings?.body as { two_factor_requirement_enabled?: boolean | null } | undefined)?.two_factor_requirement_enabled;
    const without = await optional("org:members-2fa", unreadable, () =>
      paginate(fetchFn, token, `/orgs/${account.login}/members?filter=2fa_disabled&per_page=100`, (b) => (b as { login: string }[]).map((m) => m.login)),
    );
    org = { twoFactorRequired: typeof required === "boolean" ? required : null, membersWithout2fa: without?.sort() ?? null };
  }

  const raw = await paginate(fetchFn, token, "/installation/repositories?per_page=100", (b) => (b as { repositories: RawRepo[] }).repositories);
  const repos = [];
  for (const repo of raw.sort((a, b) => a.full_name.localeCompare(b.full_name))) repos.push(await readRepo(fetchFn, token, repo, since, unreadable));

  return GitHubSnapshot.parse({ version: 1, takenAt: now.toISOString(), account, org, repos, unreadable });
}
