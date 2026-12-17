import type { AwsSnapshot } from "@assay/connectors";
import type { ControlTest } from "../types";

export const AWS_02: ControlTest<AwsSnapshot> = {
  id: "AWS-02",
  version: 1,
  title: "Every IAM user with console access has MFA",
  criteria: ["CC6.1"],
  severity: "high",
  connector: "aws",
  fixable: false,
  run: (snap) =>
    snap.iam.users.map((u) => ({
      resourceRef: u.arn,
      status: !u.consoleAccess ? "not_applicable" : u.mfaActive ? "pass" : "fail",
      observed: { consoleAccess: u.consoleAccess, mfaActive: u.mfaActive },
      reason: !u.consoleAccess
        ? `${u.name} has no console password, so console MFA doesn't apply.`
        : u.mfaActive
          ? `${u.name} signs in to the console with MFA.`
          : `${u.name} can sign in to the console with a password alone.`,
    })),
};
