import { EC2Client } from "@aws-sdk/client-ec2";
import { IAMClient } from "@aws-sdk/client-iam";
import { S3Client } from "@aws-sdk/client-s3";
import { S3ControlClient } from "@aws-sdk/client-s3-control";
import { AwsSnapshot } from "./snapshot-schema";
import { snapshotIam } from "./snapshot-iam";
import { enabledRegions, snapshotCloudTrail, snapshotGuardDuty, snapshotRds } from "./snapshot-regional";
import { snapshotS3 } from "./snapshot-s3";
import type { AwsCredentials, AwsSts } from "./sts";

/** Global services and region discovery go through here (commercial partition). */
const HOME_REGION = "us-east-1";
/** TDD: a 15-minute session per sync. */
export const AWS_SYNC_SESSION_SECONDS = 900;

/** Assumes the customer's role for one sync, with their external ID. */
export function assumeForSync(sts: AwsSts, target: { roleArn: string; externalId: string }, signal = AbortSignal.timeout(30_000)) {
  return sts.assumeRole({ ...target, sessionName: "assay-sync", durationSeconds: AWS_SYNC_SESSION_SECONDS }, signal);
}

/**
 * A pure read of the account's security configuration. It never writes, and never decides pass or
 * fail: control tests do that from what this returns.
 */
export async function snapshotAws(input: {
  accountId: string;
  credentials: AwsCredentials;
  now: Date;
  wait?: (ms: number) => Promise<void>;
}): Promise<AwsSnapshot> {
  const { credentials } = input;
  const wait = input.wait ?? ((ms) => new Promise<void>((r) => setTimeout(r, ms)));
  const iamClient = new IAMClient({ region: HOME_REGION, credentials });
  const s3Client = new S3Client({ region: HOME_REGION, credentials, followRegionRedirects: true });
  const controlClient = new S3ControlClient({ region: HOME_REGION, credentials });
  const ec2Client = new EC2Client({ region: HOME_REGION, credentials });
  try {
    const regions = await enabledRegions(ec2Client);
    const unreadable: AwsSnapshot["unreadable"] = [];
    const [iam, s3, cloudtrail, perRegion] = await Promise.all([
      snapshotIam(iamClient, wait),
      snapshotS3(s3Client, controlClient, input.accountId),
      snapshotCloudTrail(credentials, HOME_REGION, unreadable),
      Promise.all(
        regions.map(async (region) => ({
          guardduty: await snapshotGuardDuty(credentials, region, unreadable),
          rds: await snapshotRds(credentials, region, unreadable),
        })),
      ),
    ]);
    return AwsSnapshot.parse({
      version: 1,
      accountId: input.accountId,
      takenAt: input.now.toISOString(),
      regions,
      iam,
      s3,
      cloudtrail,
      guardduty: { regions: perRegion.flatMap((r) => (r.guardduty ? [r.guardduty] : [])) },
      rds: { instances: perRegion.flatMap((r) => r.rds) },
      unreadable: unreadable.sort((a, b) => `${a.service}${a.region}`.localeCompare(`${b.service}${b.region}`)),
    });
  } finally {
    for (const c of [iamClient, s3Client, controlClient, ec2Client]) c.destroy();
  }
}
