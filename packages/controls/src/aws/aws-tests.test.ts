import { AwsSnapshot } from "@assay/connectors";
import { describe, expect, it } from "vitest";
import { AWS_TESTS } from "../registry";
import { overallStatus } from "../types";
import compliantJson from "./fixtures/compliant.json";
import noncompliantJson from "./fixtures/noncompliant.json";

const compliant = AwsSnapshot.parse(compliantJson);
const noncompliant = AwsSnapshot.parse(noncompliantJson);

describe("AWS control tests", () => {
  it("cover AWS-01 to AWS-08 once each, in catalogue order", () => {
    expect(AWS_TESTS.map((t) => t.id)).toEqual(["AWS-01", "AWS-02", "AWS-03", "AWS-04", "AWS-05", "AWS-06", "AWS-07", "AWS-08"]);
  });

  describe.each(AWS_TESTS.map((t) => [t.id, t] as const))("%s", (_id, test) => {
    it("passes the compliant fixture", () => {
      expect(overallStatus(test.run(compliant))).toBe("pass");
    });

    it("fails the noncompliant fixture", () => {
      expect(overallStatus(test.run(noncompliant))).toBe("fail");
    });

    it("is pure: the same snapshot gives the same results, and the snapshot is untouched", () => {
      const before = structuredClone(noncompliant);
      expect(test.run(noncompliant)).toEqual(test.run(noncompliant));
      expect(noncompliant).toEqual(before);
    });

    it("explains every result in one sentence", () => {
      const reasons = [...test.run(compliant), ...test.run(noncompliant)].map((r) => `${r.status} ${r.resourceRef}: ${r.reason}`);
      for (const r of reasons) expect(r).toMatch(/\.$/);
      expect(reasons).toMatchSnapshot();
    });
  });
});
