// @vitest-environment node
import { describe, expect, it } from "vitest";
import { parseEnv } from "./env";

const base = { DATABASE_URL: "postgres://x@localhost/x", BETTER_AUTH_URL: "http://localhost:3000", BETTER_AUTH_SECRET: "s".repeat(40) };

describe("EMAIL_TRANSPORT=smtp", () => {
  const smtp = { ...base, EMAIL_TRANSPORT: "smtp", SMTP_HOST: "smtp.example.com", SMTP_USER: "u", SMTP_PASSWORD: "p", EMAIL_FROM: "hi@example.com" };
  it("defaults to the encrypted port and works in production", () => {
    expect(parseEnv({ ...smtp, NODE_ENV: "production" }).SMTP_PORT).toBe(465);
  });
  it.each(["SMTP_HOST", "SMTP_USER", "SMTP_PASSWORD", "EMAIL_FROM"])("refuses to start without %s", (name) => {
    expect(() => parseEnv({ ...smtp, [name]: undefined })).toThrow("EMAIL_TRANSPORT=smtp needs");
  });
});

describe("ASSAY_OPS_EMAILS", () => {
  it("is nobody when unset", () => {
    expect(parseEnv(base).ASSAY_OPS_EMAILS).toEqual([]);
  });

  it("is a trimmed, lowercased list", () => {
    expect(parseEnv({ ...base, ASSAY_OPS_EMAILS: " Ops@Assay.dev, ,b@assay.dev " }).ASSAY_OPS_EMAILS).toEqual(["ops@assay.dev", "b@assay.dev"]);
  });
});
