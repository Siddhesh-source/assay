import type { AwsSnapshot } from "@assay/connectors";
import type { ControlTest } from "../types";

const MIN_RETENTION_DAYS = 7;

export const AWS_08: ControlTest<AwsSnapshot> = {
  id: "AWS-08",
  version: 1,
  title: "RDS automated backups on, retention at least 7 days",
  criteria: ["A1.2", "CC9.1"],
  severity: "medium",
  connector: "aws",
  fixable: true,
  run: (snap) =>
    snap.rds.instances.map((db) => {
      const days = db.backupRetentionDays;
      return {
        resourceRef: db.arn,
        status: days >= MIN_RETENTION_DAYS ? "pass" : "fail",
        observed: { backupRetentionDays: days, minimumDays: MIN_RETENTION_DAYS },
        reason:
          days >= MIN_RETENTION_DAYS
            ? `${db.id} keeps automated backups for ${days} days.`
            : days === 0
              ? `${db.id} has automated backups turned off.`
              : `${db.id} keeps automated backups for only ${days} day${days === 1 ? "" : "s"}; keep at least ${MIN_RETENTION_DAYS}.`,
      };
    }),
};
