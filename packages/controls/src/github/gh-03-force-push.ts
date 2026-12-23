import type { GitHubSnapshot } from "@assay/connectors";
import type { ControlTest } from "../types";
import { archived, refused, repoRef } from "./shared";

export const GH_03: ControlTest<GitHubSnapshot> = {
  id: "GH-03",
  version: 1,
  title: "Force pushes to default branch blocked",
  criteria: ["CC8.1"],
  severity: "medium",
  connector: "github",
  fixable: true,
  run: (snap) =>
    snap.repos.map((r) => {
      if (r.archived) return archived(r);
      const denied = refused(snap, r, "protection") ?? refused(snap, r, "rules");
      const blocked = r.rules.blocksForcePushes || (r.protection !== null && !r.protection.allowsForcePushes);
      const observed = { defaultBranch: r.defaultBranch, rulesetBlocks: r.rules.blocksForcePushes, classicAllows: r.protection?.allowsForcePushes ?? null, unreadable: denied?.status ?? null };
      return {
        resourceRef: repoRef(r),
        status: blocked ? "pass" : "fail",
        observed,
        reason: blocked
          ? `Force pushes to ${r.defaultBranch} on ${r.fullName} are blocked.`
          : denied
            ? `GitHub didn't let us read all of ${r.fullName}'s branch settings, and what we could read doesn't block force pushes.`
            : `Anyone with push access can force-push ${r.defaultBranch} on ${r.fullName}, rewriting its history.`,
      };
    }),
};
