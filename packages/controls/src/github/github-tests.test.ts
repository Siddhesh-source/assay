import { GitHubSnapshot } from "@assay/connectors";
import { describe, expect, it } from "vitest";
import { GITHUB_TESTS } from "../registry";
import { overallStatus } from "../types";
import compliantJson from "./fixtures/compliant.json";
import noncompliantJson from "./fixtures/noncompliant.json";
import { GH_01 } from "./gh-01-org-2fa";
import { GH_02 } from "./gh-02-branch-review";
import { GH_03 } from "./gh-03-force-push";
import { GH_04 } from "./gh-04-merged-pr-approvals";

const compliant = GitHubSnapshot.parse(compliantJson);
const noncompliant = GitHubSnapshot.parse(noncompliantJson);
const variant = (change: (s: GitHubSnapshot) => void) => {
  const s = structuredClone(compliant);
  change(s);
  return s;
};

describe("GitHub control tests", () => {
  it("cover GH-01 to GH-06 in catalogue order", () => {
    expect(GITHUB_TESTS.map((t) => t.id)).toEqual(["GH-01", "GH-02", "GH-03", "GH-04", "GH-05", "GH-06"]);
  });

  describe.each(GITHUB_TESTS.map((t) => [t.id, t] as const))("%s", (_id, test) => {
    it("passes the compliant fixture and fails the noncompliant one", () => {
      expect(overallStatus(test.run(compliant))).toBe("pass");
      expect(overallStatus(test.run(noncompliant))).toBe("fail");
    });

    it("is pure and explains every result in one sentence", () => {
      const before = structuredClone(noncompliant);
      expect(test.run(noncompliant)).toEqual(test.run(noncompliant));
      expect(noncompliant).toEqual(before);
      const reasons = [...test.run(compliant), ...test.run(noncompliant)].map((r) => `${r.status} ${r.resourceRef}: ${r.reason}`);
      for (const r of reasons) expect(r).toMatch(/\.$/);
      expect(reasons).toMatchSnapshot();
    });
  });

  it("treats archived repos as not applicable, except for merge history", () => {
    const legacy = (id: string) => GITHUB_TESTS.find((t) => t.id === id)?.run(compliant).find((r) => r.resourceRef === "github:acme/legacy")?.status;
    expect(["GH-02", "GH-03", "GH-05", "GH-06"].map(legacy)).toEqual(["not_applicable", "not_applicable", "not_applicable", "not_applicable"]);
    expect(legacy("GH-04")).toBe("not_applicable"); // nothing merged in the window
  });

  it("GH-04 doesn't count an author approving their own PR", () => {
    const self = variant((s) => {
      const web = s.repos.find((r) => r.fullName === "acme/web");
      if (web) web.mergedPulls.items = [{ number: 1, author: "bo", mergedAt: "2026-12-01T08:00:00.000Z", approvedBy: ["bo"] }];
    });
    expect(GH_04.run(self).find((r) => r.resourceRef === "github:acme/web")).toMatchObject({ status: "fail", observed: { unreviewed: [1] } });
  });

  it("GH-02 takes the stricter of classic protection and rulesets", () => {
    const both = variant((s) => {
      const web = s.repos.find((r) => r.fullName === "acme/web");
      if (web) {
        web.protection = { requiredApprovals: 0, allowsForcePushes: false };
        web.rules.requiredApprovals = 1;
      }
    });
    expect(GH_02.run(both).find((r) => r.resourceRef === "github:acme/web")?.status).toBe("pass");
  });

  it("GH-02 and GH-03 fail and say so when GitHub refuses the branch rules", () => {
    const hidden = variant((s) => {
      const web = s.repos.find((r) => r.fullName === "acme/web");
      if (web) Object.assign(web, { protection: null, rules: { requiredApprovals: null, blocksForcePushes: false } });
      s.unreadable.push({ scope: "acme/web:rules", status: 403 });
    });
    for (const test of [GH_02, GH_03]) {
      const result = test.run(hidden).find((r) => r.resourceRef === "github:acme/web");
      expect(result).toMatchObject({ status: "fail", observed: { unreadable: 403 } });
      expect(result?.reason).toContain("didn't let us read all of acme/web's branch settings");
    }
  });

  it("GH-01 is not applicable to a personal account, and fails when 2FA can't be read", () => {
    expect(GH_01.run(variant((s) => ((s.account.type = "User"), (s.org = null))))).toEqual([]);
    expect(GH_01.run(variant((s) => (s.org = { twoFactorRequired: null, membersWithout2fa: null })))[0]?.status).toBe("fail");
  });
});
