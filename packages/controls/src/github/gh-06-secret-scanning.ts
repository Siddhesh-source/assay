import type { GitHubSnapshot } from "@assay/connectors";
import type { ControlTest } from "../types";
import { archived, repoRef } from "./shared";

export const GH_06: ControlTest<GitHubSnapshot> = {
  id: "GH-06",
  version: 1,
  title: "Secret scanning enabled",
  criteria: ["CC6.1"],
  severity: "medium",
  connector: "github",
  fixable: true,
  run: (snap) =>
    snap.repos.map((r) => {
      if (r.archived) return archived(r);
      return {
        resourceRef: repoRef(r),
        status: r.secretScanning === "enabled" ? "pass" : "fail",
        observed: { secretScanning: r.secretScanning },
        reason:
          r.secretScanning === "enabled"
            ? `Secret scanning is on for ${r.fullName}.`
            : r.secretScanning === "disabled"
              ? `Secret scanning is off for ${r.fullName}, so committed credentials go unnoticed.`
              : `GitHub didn't show us ${r.fullName}'s secret scanning setting, so we can't confirm it's on.`,
      };
    }),
};
