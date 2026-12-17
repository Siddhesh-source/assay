import type { GitHubSnapshot } from "@assay/connectors";
import type { ControlTest } from "../types";
import { repoRef } from "./shared";

export const GH_04: ControlTest<GitHubSnapshot> = {
  id: "GH-04",
  version: 1,
  title: "Every merged PR in the period had an approval",
  criteria: ["CC8.1"],
  severity: "high",
  connector: "github",
  fixable: false,
  run: (snap) =>
    snap.repos.map((r) => {
      const { items, since, truncated } = r.mergedPulls;
      // A self-approval isn't a review.
      const unreviewed = items.filter((p) => !p.approvedBy.some((login) => login !== p.author)).map((p) => p.number);
      const observed = { since, merged: items.length, unreviewed, truncated };
      if (items.length === 0) {
        return { resourceRef: repoRef(r), status: "not_applicable", observed, reason: `Nothing was merged into ${r.fullName} since ${since.slice(0, 10)}.` };
      }
      return {
        resourceRef: repoRef(r),
        status: unreviewed.length === 0 ? "pass" : "fail",
        observed,
        reason:
          unreviewed.length === 0
            ? `${items.length === 1 ? "The one PR" : `All ${items.length} PRs`} merged into ${r.fullName} since ${since.slice(0, 10)} ${items.length === 1 ? "was approved by someone other than its author" : "were approved by someone other than their author"}.`
            : `${unreviewed.length} of ${items.length} merged PR${items.length === 1 ? "" : "s"} in ${r.fullName} had no approval from someone other than their author: ${unreviewed.map((n) => `#${n}`).join(", ")}.`,
      };
    }),
};
