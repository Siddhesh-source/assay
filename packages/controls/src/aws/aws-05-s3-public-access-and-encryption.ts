import type { AwsSnapshot, PublicAccessBlock } from "@assay/connectors";
import type { ControlTest } from "../types";

const SETTINGS = ["blockPublicAcls", "ignorePublicAcls", "blockPublicPolicy", "restrictPublicBuckets"] as const;

/** AWS applies the account-level block on top of the bucket's: a setting is on if either has it on. */
function effective(bucket: PublicAccessBlock | null, account: PublicAccessBlock | null) {
  return Object.fromEntries(SETTINGS.map((s) => [s, Boolean(bucket?.[s] || account?.[s])])) as Record<(typeof SETTINGS)[number], boolean>;
}

export const AWS_05: ControlTest<AwsSnapshot> = {
  id: "AWS-05",
  version: 1,
  title: "S3 buckets block public access and encrypt by default",
  criteria: ["CC6.1", "CC6.6"],
  severity: "high",
  connector: "aws",
  fixable: true,
  run: (snap) =>
    snap.s3.buckets.map((b) => {
      const block = effective(b.publicAccessBlock, snap.s3.accountPublicAccessBlock);
      const off = SETTINGS.filter((s) => !block[s]);
      const encrypted = b.defaultEncryption !== null;
      const problems = [
        off.length > 0 ? `public access block has ${off.join(", ")} off, so the bucket could be made public` : null,
        encrypted ? null : "no default encryption is set",
      ].filter((p): p is string => p !== null);
      return {
        resourceRef: `arn:aws:s3:::${b.name}`,
        status: problems.length === 0 ? "pass" : "fail",
        observed: {
          effectivePublicAccessBlock: block,
          bucketPublicAccessBlock: b.publicAccessBlock,
          accountPublicAccessBlock: snap.s3.accountPublicAccessBlock,
          defaultEncryption: b.defaultEncryption,
        },
        reason:
          problems.length === 0
            ? `All four public access block settings are on and objects are encrypted by default (${b.defaultEncryption}).`
            : `${b.name}: ${problems.join("; ")}.`,
      };
    }),
};
