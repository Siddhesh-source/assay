// @vitest-environment node
import { describe, expect, it } from "vitest";
import { parseEnv } from "./env";

const base = { DATABASE_URL: "postgres://x@localhost/x", BETTER_AUTH_URL: "http://localhost:3000", BETTER_AUTH_SECRET: "s".repeat(40) };

describe("ASSAY_OPS_EMAILS", () => {
  it("is nobody when unset", () => {
    expect(parseEnv(base).ASSAY_OPS_EMAILS).toEqual([]);
  });

  it("is a trimmed, lowercased list", () => {
    expect(parseEnv({ ...base, ASSAY_OPS_EMAILS: " Ops@Assay.dev, ,b@assay.dev " }).ASSAY_OPS_EMAILS).toEqual(["ops@assay.dev", "b@assay.dev"]);
  });
});
