import { CloudTrailClient, GetTrailCommand, GetTrailStatusCommand, paginateListTrails } from "@aws-sdk/client-cloudtrail";
import { DescribeRegionsCommand, type EC2Client } from "@aws-sdk/client-ec2";
import { GetDetectorCommand, GuardDutyClient, paginateListDetectors } from "@aws-sdk/client-guardduty";
import { paginateDescribeDBInstances, RDSClient } from "@aws-sdk/client-rds";
import type { AwsCredentials } from "./sts";
import { errorName, read } from "./errors";
import type { AwsSnapshot } from "./snapshot-schema";

type Unreadable = AwsSnapshot["unreadable"][number];
const REFUSED = new Set(["AccessDenied", "AccessDeniedException", "UnauthorizedOperation", "AuthFailure", "UnrecognizedClientException"]);

/** Enabled regions: the defaults plus any the account opted into. */
export async function enabledRegions(ec2: EC2Client): Promise<string[]> {
  const out = await read("ec2:DescribeRegions", () => ec2.send(new DescribeRegionsCommand({ AllRegions: false })));
  return (out?.Regions ?? []).flatMap((r) => (r.RegionName ? [r.RegionName] : [])).sort();
}

/** Runs a regional read; a region that refuses us is recorded, not fatal. */
async function inRegion<T>(service: Unreadable["service"], region: string, unreadable: Unreadable[], fn: () => Promise<T>): Promise<T | null> {
  try {
    return await fn();
  } catch (error) {
    if (!REFUSED.has(errorName(error))) throw error;
    unreadable.push({ service, region, error: errorName(error) });
    return null;
  }
}

export async function snapshotCloudTrail(credentials: AwsCredentials, homeRegion: string, unreadable: Unreadable[]): Promise<AwsSnapshot["cloudtrail"]> {
  const lister = new CloudTrailClient({ region: homeRegion, credentials });
  const trails: AwsSnapshot["cloudtrail"]["trails"] = [];
  try {
    for await (const page of paginateListTrails({ client: lister }, {})) {
      for (const info of page.Trails ?? []) {
        const region = info.HomeRegion ?? homeRegion;
        const client = new CloudTrailClient({ region, credentials });
        try {
          const detail = await inRegion("cloudtrail", region, unreadable, async () => {
            const trail = await read("cloudtrail:GetTrail", () => client.send(new GetTrailCommand({ Name: info.TrailARN })));
            const status = await read("cloudtrail:GetTrailStatus", () => client.send(new GetTrailStatusCommand({ Name: info.TrailARN })));
            return { trail: trail?.Trail, isLogging: status?.IsLogging ?? false };
          });
          if (!detail?.trail) continue;
          trails.push({
            arn: detail.trail.TrailARN ?? info.TrailARN ?? "",
            name: detail.trail.Name ?? info.Name ?? "",
            homeRegion: region,
            multiRegion: detail.trail.IsMultiRegionTrail ?? false,
            organizationTrail: detail.trail.IsOrganizationTrail ?? false,
            logFileValidation: detail.trail.LogFileValidationEnabled ?? false,
            isLogging: detail.isLogging,
          });
        } finally {
          client.destroy();
        }
      }
    }
  } finally {
    lister.destroy();
  }
  return { trails };
}

export async function snapshotGuardDuty(credentials: AwsCredentials, region: string, unreadable: Unreadable[]) {
  const client = new GuardDutyClient({ region, credentials });
  try {
    const detectors = await inRegion("guardduty", region, unreadable, async () => {
      const found: { id: string; status: string }[] = [];
      for await (const page of paginateListDetectors({ client }, {})) {
        for (const id of page.DetectorIds ?? []) {
          const d = await read("guardduty:GetDetector", () => client.send(new GetDetectorCommand({ DetectorId: id })));
          found.push({ id, status: d?.Status ?? "UNKNOWN" });
        }
      }
      return found;
    });
    return detectors === null ? null : { region, detectors };
  } finally {
    client.destroy();
  }
}

export async function snapshotRds(credentials: AwsCredentials, region: string, unreadable: Unreadable[]): Promise<AwsSnapshot["rds"]["instances"]> {
  const client = new RDSClient({ region, credentials });
  try {
    const instances = await inRegion("rds", region, unreadable, async () => {
      const found: AwsSnapshot["rds"]["instances"] = [];
      for await (const page of paginateDescribeDBInstances({ client }, {})) {
        for (const db of page.DBInstances ?? []) {
          found.push({
            arn: db.DBInstanceArn ?? "",
            id: db.DBInstanceIdentifier ?? "",
            region,
            engine: db.Engine ?? "",
            storageEncrypted: db.StorageEncrypted ?? false,
            backupRetentionDays: db.BackupRetentionPeriod ?? 0,
          });
        }
      }
      return found;
    });
    return instances ?? [];
  } finally {
    client.destroy();
  }
}
