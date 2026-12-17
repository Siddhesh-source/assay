import type { GitHubRepo, GitHubSnapshot } from "@assay/connectors";

export const repoRef = (r: GitHubRepo) => `github:${r.fullName}`;

/** What GitHub refused for this repo and scope (e.g. "protection"), if it did. */
export const refused = (snap: GitHubSnapshot, r: GitHubRepo, scope: string) => snap.unreadable.find((u) => u.scope === `${r.fullName}:${scope}`) ?? null;

export const archived = (r: GitHubRepo) => ({
  resourceRef: repoRef(r),
  status: "not_applicable" as const,
  observed: { archived: true },
  reason: `${r.fullName} is archived, so nothing can be pushed to it.`,
});
