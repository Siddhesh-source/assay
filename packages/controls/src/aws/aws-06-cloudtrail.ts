import type { AwsSnapshot } from "@assay/connectors";
import type { ControlTest } from "../types";

export const AWS_06: ControlTest<AwsSnapshot> = {
  id: "AWS-06",
  version: 1,
  title: "CloudTrail enabled in all regions, log validation on",
  criteria: ["CC7.2"],
  severity: "high",
  connector: "aws",
  fixable: true,
  run: (snap) => {
    const good = snap.cloudtrail.trails.find((t) => t.multiRegion && t.logFileValidation && t.isLogging);
    const trails = snap.cloudtrail.trails.map(({ name, multiRegion, logFileValidation, isLogging }) => ({ name, multiRegion, logFileValidation, isLogging }));
    return [
      {
        resourceRef: `arn:aws:cloudtrail::${snap.accountId}:account`,
        status: good ? "pass" : "fail",
        observed: { trails },
        reason: good
          ? `Trail ${good.name} logs every region with log file validation on.`
          : trails.length === 0
            ? "No CloudTrail trail exists, so API activity isn't recorded."
            : "No trail is multi-region, logging, and validating its log files, so activity in some regions or tampering with logs could go unseen.",
      },
    ];
  },
};
