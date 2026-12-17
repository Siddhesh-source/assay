import type { AwsSnapshot } from "@assay/connectors";
import type { ControlTest } from "../types";

export const AWS_04: ControlTest<AwsSnapshot> = {
  id: "AWS-04",
  version: 1,
  title: "RDS instances encrypted at rest",
  criteria: ["CC6.1", "CC6.7"],
  severity: "high",
  connector: "aws",
  fixable: true,
  run: (snap) =>
    snap.rds.instances.map((db) => ({
      resourceRef: db.arn,
      status: db.storageEncrypted ? "pass" : "fail",
      observed: { storageEncrypted: db.storageEncrypted, region: db.region, engine: db.engine },
      reason: db.storageEncrypted
        ? `${db.id} stores its data encrypted.`
        : `${db.id} stores its data unencrypted; encryption can only be turned on by restoring an encrypted copy.`,
    })),
};
