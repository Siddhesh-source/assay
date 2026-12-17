import type { GitHubSnapshot } from "@assay/connectors";
import type { ControlTest } from "../types";

export const GH_01: ControlTest<GitHubSnapshot> = {
  id: "GH-01",
  version: 1,
  title: "All org members have 2FA",
  criteria: ["CC6.1"],
  severity: "high",
  connector: "github",
  fixable: false,
  run: (snap) => {
    if (!snap.org) return [];
    const { twoFactorRequired, membersWithout2fa } = snap.org;
    const resourceRef = `github:org/${snap.account.login}`;
    const observed = { twoFactorRequired, membersWithout2fa };
    if (membersWithout2fa && membersWithout2fa.length > 0) {
      const n = membersWithout2fa.length;
      return [{ resourceRef, status: "fail", observed, reason: `${n} member${n === 1 ? "" : "s"} of ${snap.account.login} sign${n === 1 ? "s" : ""} in without 2FA.` }];
    }
    if (twoFactorRequired || membersWithout2fa) {
      return [{ resourceRef, status: "pass", observed, reason: twoFactorRequired ? `${snap.account.login} requires 2FA for every member.` : `Every member of ${snap.account.login} has 2FA on.` }];
    }
    return [{ resourceRef, status: "fail", observed, reason: `GitHub didn't let us read ${snap.account.login}'s 2FA status, so we can't confirm every member has it.` }];
  },
};
