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
