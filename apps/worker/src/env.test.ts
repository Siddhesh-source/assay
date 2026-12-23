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
    expect(() => parseEnv({ ...base, ASSAY_APP_URL: "not a url" })).toThrow();
  });

  it("needs both storage keys or neither, and a bucket", () => {
    expect(() => parseEnv({ ...base, ASSAY_S3_ACCESS_KEY_ID: "id" })).toThrow("or neither");
    expect(() => parseEnv({ DATABASE_URL: base.DATABASE_URL })).toThrow();
  });

  it("needs both Google client values, and the KMS key with them", () => {
    expect(() => parseEnv({ ...base, ASSAY_GOOGLE_WORKSPACE_CLIENT_ID: "cid" })).toThrow("or neither");
    expect(() => parseEnv({ ...base, ASSAY_GOOGLE_WORKSPACE_CLIENT_ID: "cid", ASSAY_GOOGLE_WORKSPACE_CLIENT_SECRET: "cs" })).toThrow("ASSAY_KMS_KEY_ID");
  });

  it("needs both GitHub App values, and expands escaped newlines in the key", () => {
    expect(() => parseEnv({ ...base, GITHUB_APP_ID: "123" })).toThrow("or neither");
    expect(() => parseEnv({ ...base, GITHUB_APP_ID: "abc", GITHUB_APP_PRIVATE_KEY: "k" })).toThrow("numeric");
    expect(parseEnv({ ...base, GITHUB_APP_ID: "123", GITHUB_APP_PRIVATE_KEY: "-----BEGIN-----\\nabc\\n-----END-----" }).GITHUB_APP_PRIVATE_KEY).toBe("-----BEGIN-----\nabc\n-----END-----");
  });
});
