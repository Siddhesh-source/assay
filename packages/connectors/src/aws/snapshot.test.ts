import { CloudTrailClient, GetTrailCommand, GetTrailStatusCommand, ListTrailsCommand } from "@aws-sdk/client-cloudtrail";
import { DescribeRegionsCommand, EC2Client } from "@aws-sdk/client-ec2";
import { GetDetectorCommand, GuardDutyClient, ListDetectorsCommand } from "@aws-sdk/client-guardduty";
import { GenerateCredentialReportCommand, GetCredentialReportCommand, IAMClient } from "@aws-sdk/client-iam";
import { DescribeDBInstancesCommand, RDSClient } from "@aws-sdk/client-rds";
import { ListBucketsCommand, S3Client } from "@aws-sdk/client-s3";
import { GetPublicAccessBlockCommand, S3ControlClient } from "@aws-sdk/client-s3-control";
import { mockClient } from "aws-sdk-client-mock";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { assumeForSync, snapshotAws } from "./snapshot";
import type { AwsSts } from "./sts";

const mocks = {
  ec2: mockClient(EC2Client),
  iam: mockClient(IAMClient),
  s3: mockClient(S3Client),
  control: mockClient(S3ControlClient),
  trail: mockClient(CloudTrailClient),
  gd: mockClient(GuardDutyClient),
  rds: mockClient(RDSClient),
};
const credentials = { accessKeyId: "AKIA-TEST", secretAccessKey: "test", sessionToken: "test" };
const awsError = (name: string) => Object.assign(new Error(name), { name });
const regionOf = async (client: { config: { region: () => Promise<string> } }) => client.config.region();

beforeEach(() => {
  mocks.ec2.on(DescribeRegionsCommand).resolves({ Regions: [{ RegionName: "us-east-1" }, { RegionName: "eu-west-1" }] });
  mocks.iam.on(GenerateCredentialReportCommand).resolves({ State: "COMPLETE" });
  mocks.iam.on(GetCredentialReportCommand).resolves({
    Content: Buffer.from("user,arn,password_enabled,mfa_active,access_key_1_active,access_key_1_last_rotated,access_key_2_active,access_key_2_last_rotated\n<root_account>,arn:aws:iam::123456789012:root,not_supported,true,false,N/A,false,N/A"),
  });
  mocks.control.on(GetPublicAccessBlockCommand).rejects(awsError("NoSuchPublicAccessBlockConfiguration"));
  mocks.s3.on(ListBucketsCommand).resolves({ Buckets: [] });
  mocks.trail
    .on(ListTrailsCommand)
    .resolvesOnce({ Trails: [{ TrailARN: "arn:aws:cloudtrail:us-east-1:123456789012:trail/org", Name: "org", HomeRegion: "us-east-1" }], NextToken: "t2" })
    .resolves({ Trails: [{ TrailARN: "arn:aws:cloudtrail:eu-west-1:123456789012:trail/eu", Name: "eu", HomeRegion: "eu-west-1" }] });
  mocks.trail.on(GetTrailCommand, { Name: "arn:aws:cloudtrail:us-east-1:123456789012:trail/org" }).resolves({
    Trail: { TrailARN: "arn:aws:cloudtrail:us-east-1:123456789012:trail/org", Name: "org", IsMultiRegionTrail: true, LogFileValidationEnabled: true, IsOrganizationTrail: false },
  });
  mocks.trail.on(GetTrailCommand, { Name: "arn:aws:cloudtrail:eu-west-1:123456789012:trail/eu" }).resolves({
    Trail: { TrailARN: "arn:aws:cloudtrail:eu-west-1:123456789012:trail/eu", Name: "eu", IsMultiRegionTrail: false, LogFileValidationEnabled: false },
  });
  mocks.trail.on(GetTrailStatusCommand).resolves({ IsLogging: true });
});
afterEach(() => Object.values(mocks).forEach((m) => m.reset()));

describe("snapshotAws", () => {
  it("reads every enabled region; a region refused by an SCP is recorded, not fatal", async () => {
    mocks.gd.on(ListDetectorsCommand).callsFake(async (_input, getClient) => {
      if ((await regionOf(getClient())) === "eu-west-1") throw awsError("AccessDeniedException");
      return { DetectorIds: ["d-1"] };
    });
    mocks.gd.on(GetDetectorCommand).resolves({ Status: "ENABLED" });
    mocks.rds
      .on(DescribeDBInstancesCommand)
      .callsFake(async (input: { Marker?: string }, getClient) => {
        const region = await regionOf(getClient());
        if (region !== "us-east-1") return { DBInstances: [] };
        return input.Marker
          ? { DBInstances: [{ DBInstanceArn: "arn:aws:rds:us-east-1:123456789012:db:b", DBInstanceIdentifier: "b", Engine: "mysql", StorageEncrypted: false, BackupRetentionPeriod: 0 }] }
          : { DBInstances: [{ DBInstanceArn: "arn:aws:rds:us-east-1:123456789012:db:a", DBInstanceIdentifier: "a", Engine: "postgres", StorageEncrypted: true, BackupRetentionPeriod: 7 }], Marker: "m2" };
      });

    const snapshot = await snapshotAws({ accountId: "123456789012", credentials, now: new Date("2026-12-17T08:00:00Z") });

    expect(snapshot).toMatchObject({ version: 1, accountId: "123456789012", takenAt: "2026-12-17T08:00:00.000Z", regions: ["eu-west-1", "us-east-1"] });
    expect(snapshot.cloudtrail.trails).toEqual([
      { arn: "arn:aws:cloudtrail:us-east-1:123456789012:trail/org", name: "org", homeRegion: "us-east-1", multiRegion: true, organizationTrail: false, logFileValidation: true, isLogging: true },
      { arn: "arn:aws:cloudtrail:eu-west-1:123456789012:trail/eu", name: "eu", homeRegion: "eu-west-1", multiRegion: false, organizationTrail: false, logFileValidation: false, isLogging: true },
    ]);
    expect(snapshot.guardduty.regions).toEqual([{ region: "us-east-1", detectors: [{ id: "d-1", status: "ENABLED" }] }]);
    expect(snapshot.unreadable).toEqual([{ service: "guardduty", region: "eu-west-1", error: "AccessDeniedException" }]);
    expect(snapshot.rds.instances.map((i) => [i.id, i.storageEncrypted, i.backupRetentionDays])).toEqual([
      ["a", true, 7],
      ["b", false, 0],
    ]);
    expect(JSON.stringify(snapshot)).not.toContain("AKIA-TEST");
  });

  it("records a region with no GuardDuty detector as an empty list", async () => {
    mocks.gd.on(ListDetectorsCommand).resolves({ DetectorIds: [] });
    mocks.rds.on(DescribeDBInstancesCommand).resolves({ DBInstances: [] });
    const snapshot = await snapshotAws({ accountId: "123456789012", credentials, now: new Date() });
    expect(snapshot.guardduty.regions).toEqual([
      { region: "eu-west-1", detectors: [] },
      { region: "us-east-1", detectors: [] },
    ]);
    expect(snapshot.unreadable).toEqual([]);
  });

  it("fails the sync on errors other than a refused region", async () => {
    mocks.gd.on(ListDetectorsCommand).rejects(awsError("InternalServerErrorException"));
    mocks.rds.on(DescribeDBInstancesCommand).resolves({ DBInstances: [] });
    await expect(snapshotAws({ accountId: "123456789012", credentials, now: new Date() })).rejects.toThrow("InternalServerErrorException");
  });
});

describe("assumeForSync", () => {
  it("uses a 15-minute session with the integration's external ID", async () => {
    const calls: unknown[] = [];
    const sts: AwsSts = {
      assumeRole: async (input) => {
        calls.push(input);
        return credentials;
      },
      callerAccount: async () => "123456789012",
    };
    await assumeForSync(sts, { roleArn: "arn:aws:iam::123456789012:role/AssayReadOnly", externalId: "e".repeat(64) });
    expect(calls).toEqual([
      { roleArn: "arn:aws:iam::123456789012:role/AssayReadOnly", externalId: "e".repeat(64), sessionName: "assay-sync", durationSeconds: 900 },
    ]);
  });
});
