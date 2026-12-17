import type { AwsSnapshot } from "@assay/connectors";
import type { ControlTest } from "../types";

const MAX_AGE_DAYS = 90;
const DAY_MS = 86_400_000;

export const AWS_03: ControlTest<AwsSnapshot> = {
  id: "AWS-03",
  version: 1,
  title: "No IAM access keys older than 90 days",
  criteria: ["CC6.1"],
  severity: "medium",
  connector: "aws",
  fixable: false,
  run: (snap) => {
    const now = Date.parse(snap.takenAt);
    return snap.iam.users.map((u) => {
      const active = u.accessKeys
        .filter((k) => k.active)
        .map((k) => ({ slot: k.slot, lastRotated: k.lastRotated, ageDays: k.lastRotated ? Math.floor((now - Date.parse(k.lastRotated)) / DAY_MS) : null }));
      const stale = active.filter((k) => k.ageDays === null || k.ageDays > MAX_AGE_DAYS);
      const oldest = Math.max(...stale.map((k) => k.ageDays ?? Number.POSITIVE_INFINITY));
      return {
        resourceRef: u.arn,
        status: active.length === 0 ? "not_applicable" : stale.length === 0 ? "pass" : "fail",
        observed: { activeKeys: active, maxAgeDays: MAX_AGE_DAYS },
        reason:
          active.length === 0
            ? `${u.name} has no active access keys.`
            : stale.length === 0
              ? `Every active access key for ${u.name} was rotated in the last ${MAX_AGE_DAYS} days.`
              : Number.isFinite(oldest)
                ? `${u.name} has an active access key ${oldest} days old; rotate keys at least every ${MAX_AGE_DAYS} days.`
                : `${u.name} has an active access key with no rotation date, so its age can't be shown to be under ${MAX_AGE_DAYS} days.`,
      };
    });
  },
};
