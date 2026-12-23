import type { GitHubSnapshot } from "@assay/connectors";
import type { ControlTest } from "../types";
import { archived, refused, repoRef } from "./shared";

export const GH_02: ControlTest<GitHubSnapshot> = {
  id: "GH-02",
  version: 1,
  title: "Default branch protected; at least 1 approving review required",
  criteria: ["CC8.1"],
  severity: "high",
  connector: "github",
  fixable: true,
  run: (snap) =>
    snap.repos.map((r) => {
      if (r.archived) return archived(r);
      const denied = refused(snap, r, "protection") ?? refused(snap, r, "rules");
      // Classic protection and rulesets both apply; the stricter one wins.
      const approvals = Math.max(r.protection?.requiredApprovals ?? 0, r.rules.requiredApprovals ?? 0);
      const observed = { defaultBranch: r.defaultBranch, classicApprovals: r.protection?.requiredApprovals ?? null, rulesetApprovals: r.rules.requiredApprovals, unreadable: denied?.status ?? null };
      if (approvals >= 1) {
        return { resourceRef: repoRef(r), status: "pass", observed, reason: `${r.defaultBranch} on ${r.fullName} needs ${approvals} approving review${approvals === 1 ? "" : "s"} before a merge.` };
      }
      return {
        resourceRef: repoRef(r),
        status: "fail",
        observed,
        reason: denied
          ? `GitHub didn't let us read all of ${r.fullName}'s branch settings, and what we could read doesn't require a review.`
          : `${r.defaultBranch} on ${r.fullName} can be changed without an approving review.`,
      };
    }),
};
