import type { AwsSnapshot } from "@assay/connectors";
import type { ControlTest } from "../types";

export const AWS_07: ControlTest<AwsSnapshot> = {
  id: "AWS-07",
  version: 1,
  title: "GuardDuty enabled",
  criteria: ["CC7.2"],
  severity: "medium",
  connector: "aws",
  fixable: true,
  run: (snap) =>
    snap.regions.map((region) => {
      const refused = snap.unreadable.find((u) => u.service === "guardduty" && u.region === region);
      const detectors = snap.guardduty.regions.find((r) => r.region === region)?.detectors ?? [];
      const enabled = detectors.some((d) => d.status === "ENABLED");
      return {
        resourceRef: `arn:aws:guardduty:${region}:${snap.accountId}:account`,
        status: enabled ? "pass" : "fail",
        observed: refused ? { region, unreadable: refused.error } : { region, detectors },
        reason: refused
          ? `AWS refused to show GuardDuty in ${region} (${refused.error}), so we can't confirm it's on.`
          : enabled
            ? `GuardDuty is on in ${region}.`
            : `GuardDuty is off in ${region}, so threats there go undetected.`,
      };
    }),
};
