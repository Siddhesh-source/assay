import { GenerateCredentialReportCommand, GetCredentialReportCommand, IAMClient } from "@aws-sdk/client-iam";
import { GetBucketEncryptionCommand, GetPublicAccessBlockCommand, ListBucketsCommand, S3Client } from "@aws-sdk/client-s3";
import { GetPublicAccessBlockCommand as GetAccountPublicAccessBlockCommand, S3ControlClient } from "@aws-sdk/client-s3-control";
import { mockClient } from "aws-sdk-client-mock";
import { afterEach, describe, expect, it } from "vitest";
import { AwsThrottledError } from "./errors";
import { IamSnapshot, S3Snapshot } from "./snapshot-schema";
import { parseCredentialReport, snapshotIam } from "./snapshot-iam";
import { snapshotS3 } from "./snapshot-s3";

const iam = mockClient(IAMClient);
const s3 = mockClient(S3Client);
const control = mockClient(S3ControlClient);
afterEach(() => {
  iam.reset();
  s3.reset();
  control.reset();
});

const awsError = (name: string) => Object.assign(new Error(name), { name });
const noWait = async () => {};

// A real report's shape, trimmed to the columns we read (AWS adds more; order doesn't matter).
const REPORT = [
  "user,arn,password_enabled,mfa_active,access_key_1_active,access_key_1_last_rotated,access_key_2_active,access_key_2_last_rotated",
  "<root_account>,arn:aws:iam::123456789012:root,not_supported,true,false,N/A,false,N/A",
  "alice,arn:aws:iam::123456789012:user/alice,true,false,true,2026-01-05T10:00:00+00:00,false,N/A",
  "ci,arn:aws:iam::123456789012:user/ci,false,false,true,2026-11-30T08:00:00+00:00,true,2026-12-01T08:00:00+00:00",
].join("\n");

describe("IAM credential report", () => {
  it("waits for the report, then reads root and users as flags and dates only", async () => {
    iam
      .on(GenerateCredentialReportCommand)
      .resolvesOnce({ State: "STARTED" })
      .resolvesOnce({ State: "INPROGRESS" })
      .resolves({ State: "COMPLETE" });
    iam.on(GetCredentialReportCommand).resolves({ Content: Buffer.from(REPORT) });

    const snapshot = await snapshotIam(new IAMClient({}), noWait);
    expect(IamSnapshot.parse(snapshot)).toEqual(snapshot);
    expect(iam.commandCalls(GenerateCredentialReportCommand)).toHaveLength(3);
    expect(snapshot.root).toEqual({ mfaActive: true, activeAccessKeys: 0 });
    expect(snapshot.users).toEqual([
      {
        name: "alice",
        arn: "arn:aws:iam::123456789012:user/alice",
        consoleAccess: true,
        mfaActive: false,
        accessKeys: [
          { slot: 1, active: true, lastRotated: "2026-01-05T10:00:00.000Z" },
          { slot: 2, active: false, lastRotated: null },
        ],
      },
      {
        name: "ci",
        arn: "arn:aws:iam::123456789012:user/ci",
        consoleAccess: false,
        mfaActive: false,
        accessKeys: [
          { slot: 1, active: true, lastRotated: "2026-11-30T08:00:00.000Z" },
          { slot: 2, active: true, lastRotated: "2026-12-01T08:00:00.000Z" },
        ],
      },
    ]);
  });

  it("counts the root account's active keys", () => {
    const report = REPORT.replace("not_supported,true,false,N/A,false,N/A", "not_supported,false,true,2025-01-01T00:00:00+00:00,true,2025-02-01T00:00:00+00:00");
    expect(parseCredentialReport(report).root).toEqual({ mfaActive: false, activeAccessKeys: 2 });
  });

  it("gives up on a report that never completes", async () => {
    iam.on(GenerateCredentialReportCommand).resolves({ State: "INPROGRESS" });
    await expect(snapshotIam(new IAMClient({}), noWait)).rejects.toThrow("took too long");
  });

  it("turns throttling into a retryable error", async () => {
    iam.on(GenerateCredentialReportCommand).rejects(awsError("Throttling"));
    await expect(snapshotIam(new IAMClient({}), noWait)).rejects.toBeInstanceOf(AwsThrottledError);
  });
});

describe("S3", () => {
  const fullBlock = { BlockPublicAcls: true, IgnorePublicAcls: true, BlockPublicPolicy: true, RestrictPublicBuckets: true };

  it("reads every bucket across pages, with its block, encryption and the account block", async () => {
    control.on(GetAccountPublicAccessBlockCommand).resolves({ PublicAccessBlockConfiguration: fullBlock });
    s3.on(ListBucketsCommand)
      .resolvesOnce({ Buckets: [{ Name: "logs", BucketRegion: "eu-west-1" }], ContinuationToken: "next" })
      .resolves({ Buckets: [{ Name: "assets", BucketRegion: "us-east-1" }] });
    s3.on(GetPublicAccessBlockCommand, { Bucket: "logs" }).resolves({ PublicAccessBlockConfiguration: { ...fullBlock, RestrictPublicBuckets: false } });
    s3.on(GetPublicAccessBlockCommand, { Bucket: "assets" }).rejects(awsError("NoSuchPublicAccessBlockConfiguration"));
    s3.on(GetBucketEncryptionCommand, { Bucket: "logs" }).resolves({
      ServerSideEncryptionConfiguration: { Rules: [{ ApplyServerSideEncryptionByDefault: { SSEAlgorithm: "aws:kms" } }] },
    });
    s3.on(GetBucketEncryptionCommand, { Bucket: "assets" }).rejects(awsError("ServerSideEncryptionConfigurationNotFoundError"));

    const snapshot = await snapshotS3(new S3Client({}), new S3ControlClient({}), "123456789012");
    expect(S3Snapshot.parse(snapshot)).toEqual(snapshot);
    expect(control.commandCalls(GetAccountPublicAccessBlockCommand)[0]?.args[0].input).toEqual({ AccountId: "123456789012" });
    expect(snapshot).toEqual({
      accountPublicAccessBlock: { blockPublicAcls: true, ignorePublicAcls: true, blockPublicPolicy: true, restrictPublicBuckets: true },
      buckets: [
        {
          name: "logs",
          region: "eu-west-1",
          publicAccessBlock: { blockPublicAcls: true, ignorePublicAcls: true, blockPublicPolicy: true, restrictPublicBuckets: false },
          defaultEncryption: "aws:kms",
        },
        { name: "assets", region: "us-east-1", publicAccessBlock: null, defaultEncryption: null },
      ],
    });
  });

  it("records no account block as null", async () => {
    control.on(GetAccountPublicAccessBlockCommand).rejects(awsError("NoSuchPublicAccessBlockConfiguration"));
    s3.on(ListBucketsCommand).resolves({ Buckets: [] });
    expect(await snapshotS3(new S3Client({}), new S3ControlClient({}), "123456789012")).toEqual({ accountPublicAccessBlock: null, buckets: [] });
  });

  it("lets access denied through as an error, not as a missing setting", async () => {
    control.on(GetAccountPublicAccessBlockCommand).rejects(awsError("AccessDenied"));
    await expect(snapshotS3(new S3Client({}), new S3ControlClient({}), "123456789012")).rejects.toThrow("AccessDenied");
  });
});
