import type { AwsSnapshot } from "@assay/connectors";
import type { ControlTest } from "../types";

export const AWS_01: ControlTest<AwsSnapshot> = {
  id: "AWS-01",
  version: 1,
  title: "Root account has MFA and no access keys",
  criteria: ["CC6.1"],
  severity: "critical",
  connector: "aws",
  fixable: false,
  run: (snap) => {
    const { mfaActive, activeAccessKeys } = snap.iam.root;
    const ok = mfaActive && activeAccessKeys === 0;
    return [
      {
        resourceRef: `arn:aws:iam::${snap.accountId}:root`,
        status: ok ? "pass" : "fail",
        observed: { mfaActive, activeAccessKeys },
        reason: ok
          ? "The root account has MFA on and no access keys."
          : !mfaActive && activeAccessKeys > 0
            ? `The root account has no MFA and ${activeAccessKeys} active access key${activeAccessKeys === 1 ? "" : "s"}, so a leaked password or key gives full control.`
            : !mfaActive
              ? "The root account has no MFA, so its password alone gives full control of the account."
              : `The root account has ${activeAccessKeys} active access key${activeAccessKeys === 1 ? "" : "s"}; root keys can't be scoped down and should be deleted.`,
      },
    ];
  },
};
