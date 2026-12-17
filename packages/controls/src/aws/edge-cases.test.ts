import { AwsSnapshot } from "@assay/connectors";
import { describe, expect, it } from "vitest";
import { AWS_03 } from "./aws-03-access-key-age";
import { AWS_05 } from "./aws-05-s3-public-access-and-encryption";
import { AWS_06 } from "./aws-06-cloudtrail";
import { AWS_07 } from "./aws-07-guardduty";
import compliantJson from "./fixtures/compliant.json";

const base = AwsSnapshot.parse(compliantJson);
/** The one item a test expects to be there; failing loudly beats a non-null assertion. */
const only = <T>(item: T | undefined): T => {
  if (item === undefined) throw new Error("expected an item");
  return item;
};
const withSnap = (change: (s: AwsSnapshot) => void) => {
  const s = structuredClone(base);
  change(s);
  return s;
};

describe("edge cases", () => {
  it("AWS-03 counts age from the snapshot's takenAt, not the clock: 90 days passes, 91 fails", () => {
    const at = (days: number) =>
      AWS_03.run(withSnap((s) => {
        only(only(s.iam.users[0]).accessKeys[0]).lastRotated = new Date(Date.parse(s.takenAt) - days * 86_400_000).toISOString();
      }))[0]?.status;
    expect([at(90), at(91)]).toEqual(["pass", "fail"]);
  });

  it("AWS-05: the account-level block covers a bucket with none of its own, and a bucket's own block covers a missing account one", () => {
    expect(AWS_05.run(base)[0]?.status).toBe("pass");
    const own = withSnap((s) => {
      s.s3.accountPublicAccessBlock = null;
      only(s.s3.buckets[0]).publicAccessBlock = { blockPublicAcls: true, ignorePublicAcls: true, blockPublicPolicy: true, restrictPublicBuckets: true };
    });
    expect(AWS_05.run(own)[0]?.status).toBe("pass");
  });

  it("AWS-06 needs one trail with all three properties, not three trails with one each", () => {
    const split = withSnap((s) => {
      const t = only(s.cloudtrail.trails[0]);
      s.cloudtrail.trails = [
        { ...t, name: "a", logFileValidation: false, isLogging: false },
        { ...t, name: "b", multiRegion: false, isLogging: false },
        { ...t, name: "c", multiRegion: false, logFileValidation: false },
      ];
    });
    expect(AWS_06.run(split)[0]?.status).toBe("fail");
  });

  it("AWS-07 fails a region it couldn't read and says why, rather than guessing", () => {
    const refused = withSnap((s) => {
      s.guardduty.regions = s.guardduty.regions.filter((r) => r.region !== "eu-west-1");
      s.unreadable = [{ service: "guardduty", region: "eu-west-1", error: "AccessDeniedException" }];
    });
    const eu = AWS_07.run(refused).find((r) => r.resourceRef.includes("eu-west-1"));
    expect(eu).toMatchObject({ status: "fail", observed: { region: "eu-west-1", unreadable: "AccessDeniedException" } });
  });

  it("tests with no resources to check are not applicable", () => {
    const empty = withSnap((s) => {
      s.rds.instances = [];
      s.s3.buckets = [];
    });
    expect(AWS_05.run(empty)).toEqual([]);
  });
});
