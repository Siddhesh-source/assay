import { GetBucketEncryptionCommand, GetPublicAccessBlockCommand, paginateListBuckets, type S3Client } from "@aws-sdk/client-s3";
import { GetPublicAccessBlockCommand as GetAccountPublicAccessBlockCommand, type S3ControlClient } from "@aws-sdk/client-s3-control";
import { read } from "./errors";
import type { PublicAccessBlock, S3Snapshot } from "./snapshot-schema";

type RawBlock = { BlockPublicAcls?: boolean; IgnorePublicAcls?: boolean; BlockPublicPolicy?: boolean; RestrictPublicBuckets?: boolean } | undefined;

const toBlock = (b: RawBlock): PublicAccessBlock | null =>
  b
    ? {
        blockPublicAcls: b.BlockPublicAcls ?? false,
        ignorePublicAcls: b.IgnorePublicAcls ?? false,
        blockPublicPolicy: b.BlockPublicPolicy ?? false,
        restrictPublicBuckets: b.RestrictPublicBuckets ?? false,
      }
    : null;

/** Every bucket with its public access block and default encryption, plus the account-level block. */
export async function snapshotS3(s3: S3Client, control: S3ControlClient, accountId: string): Promise<S3Snapshot> {
  const account = await read(
    "s3control:GetPublicAccessBlock",
    () => control.send(new GetAccountPublicAccessBlockCommand({ AccountId: accountId })),
    ["NoSuchPublicAccessBlockConfiguration"],
  );

  const buckets: S3Snapshot["buckets"] = [];
  for await (const page of paginateListBuckets({ client: s3 }, {})) {
    for (const b of page.Buckets ?? []) {
      const name = b.Name ?? "";
      const block = await read("s3:GetPublicAccessBlock", () => s3.send(new GetPublicAccessBlockCommand({ Bucket: name })), [
        "NoSuchPublicAccessBlockConfiguration",
      ]);
      const encryption = await read("s3:GetBucketEncryption", () => s3.send(new GetBucketEncryptionCommand({ Bucket: name })), [
        "ServerSideEncryptionConfigurationNotFoundError",
      ]);
      const rule = encryption?.ServerSideEncryptionConfiguration?.Rules?.[0]?.ApplyServerSideEncryptionByDefault;
      buckets.push({
        name,
        region: b.BucketRegion ?? null,
        publicAccessBlock: toBlock(block?.PublicAccessBlockConfiguration),
        defaultEncryption: rule?.SSEAlgorithm ?? null,
      });
    }
  }
  return { accountPublicAccessBlock: toBlock(account?.PublicAccessBlockConfiguration), buckets };
}
