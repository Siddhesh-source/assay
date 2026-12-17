import { z } from "zod";

// The AWS snapshot: what the connector read, and all a control test may look at. No credential
// values, ever: only flags, dates and resource names.

const isoDate = z.iso.datetime({ offset: true });

export const PublicAccessBlock = z.object({
  blockPublicAcls: z.boolean(),
  ignorePublicAcls: z.boolean(),
  blockPublicPolicy: z.boolean(),
  restrictPublicBuckets: z.boolean(),
});
export type PublicAccessBlock = z.infer<typeof PublicAccessBlock>;

export const IamSnapshot = z.object({
  root: z.object({ mfaActive: z.boolean(), activeAccessKeys: z.number().int().min(0) }),
  users: z.array(
    z.object({
      name: z.string(),
      arn: z.string(),
      consoleAccess: z.boolean(),
      mfaActive: z.boolean(),
      accessKeys: z.array(z.object({ slot: z.union([z.literal(1), z.literal(2)]), active: z.boolean(), lastRotated: isoDate.nullable() })),
    }),
  ),
});
export type IamSnapshot = z.infer<typeof IamSnapshot>;

export const S3Snapshot = z.object({
  accountPublicAccessBlock: PublicAccessBlock.nullable(),
  buckets: z.array(
    z.object({
      name: z.string(),
      region: z.string().nullable(),
      publicAccessBlock: PublicAccessBlock.nullable(),
      /** Default encryption algorithm (AES256, aws:kms, aws:kms:dsse), or null if none is set. */
      defaultEncryption: z.string().nullable(),
    }),
  ),
});
export type S3Snapshot = z.infer<typeof S3Snapshot>;

export const CloudTrailSnapshot = z.object({
  trails: z.array(
    z.object({
      arn: z.string(),
      name: z.string(),
      homeRegion: z.string(),
      multiRegion: z.boolean(),
      organizationTrail: z.boolean(),
      logFileValidation: z.boolean(),
      isLogging: z.boolean(),
    }),
  ),
});

export const GuardDutySnapshot = z.object({
  regions: z.array(z.object({ region: z.string(), detectors: z.array(z.object({ id: z.string(), status: z.string() })) })),
});

export const RdsSnapshot = z.object({
  instances: z.array(
    z.object({
      arn: z.string(),
      id: z.string(),
      region: z.string(),
      engine: z.string(),
      storageEncrypted: z.boolean(),
      backupRetentionDays: z.number().int().min(0),
    }),
  ),
});

/** A regional read AWS refused (often an SCP blocking unused regions). Tests report it, never guess. */
export const Unreadable = z.object({ service: z.enum(["guardduty", "rds", "cloudtrail"]), region: z.string(), error: z.string() });

export const AwsSnapshot = z.object({
  version: z.literal(1),
  accountId: z.string().regex(/^\d{12}$/),
  takenAt: isoDate,
  /** Regions enabled for the account; regional services are read in each. */
  regions: z.array(z.string()),
  iam: IamSnapshot,
  s3: S3Snapshot,
  cloudtrail: CloudTrailSnapshot,
  guardduty: GuardDutySnapshot,
  rds: RdsSnapshot,
  unreadable: z.array(Unreadable),
});
export type AwsSnapshot = z.infer<typeof AwsSnapshot>;
