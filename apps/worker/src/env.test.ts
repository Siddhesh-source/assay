import { describe, expect, it } from "vitest";
import { parseEnv } from "./env";

const base = { DATABASE_URL: "postgres://app_user@localhost/assay", ASSAY_S3_BUCKET: "assay-evidence" };

describe("worker env", () => {
  it("defaults the regions and treats empty values as unset", () => {
    expect(parseEnv({ ...base, ASSAY_S3_ENDPOINT: "", ASSAY_S3_ACCESS_KEY_ID: " " })).toMatchObject({
      ASSAY_AWS_REGION: "us-east-1",
      ASSAY_S3_REGION: "auto",
      ASSAY_S3_ENDPOINT: undefined,
      ASSAY_S3_ACCESS_KEY_ID: undefined,
    });
  });

  it("needs both storage keys or neither, and a bucket", () => {
    expect(() => parseEnv({ ...base, ASSAY_S3_ACCESS_KEY_ID: "id" })).toThrow("or neither");
    expect(() => parseEnv({ DATABASE_URL: base.DATABASE_URL })).toThrow();
  });
});
