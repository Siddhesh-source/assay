// @vitest-environment node
import { can, ROLES, type Action } from "@assay/auth";
import { describe, expect, it } from "vitest";
import * as list from "../../app/api/v1/orgs/[org]/integrations/route";
import * as register from "../../app/api/v1/orgs/[org]/integrations/aws/route";
import * as verify from "../../app/api/v1/orgs/[org]/integrations/[id]/verify/route";
import * as sync from "../../app/api/v1/orgs/[org]/integrations/[id]/sync/route";
import * as githubInstall from "../../app/api/v1/orgs/[org]/integrations/github/install/route";
import * as departed from "../../app/api/v1/orgs/[org]/integrations/[id]/departed/route";
import * as googleStart from "../../app/api/v1/orgs/[org]/integrations/google/start/route";
import * as googleCallback from "../../app/api/v1/integrations/google/callback/route";
import * as githubCallback from "../../app/api/v1/integrations/github/callback/route";
import { parseEnv } from "../server/env";
import { ROUTE_ACCESS, type RouteAccess } from "./define-route";

const rolesOf = (handler: unknown) => (handler as { [ROUTE_ACCESS]: RouteAccess })[ROUTE_ACCESS];
const allowed = (action: Action) => ROLES.filter((r) => can(r, action));

describe("integration routes follow the permission map", () => {
  it.each([
    ["GET integrations", list.GET, "integration:read"],
    ["POST integrations/aws", register.POST, "integration:create"],
    ["POST integrations/:id/verify", verify.POST, "integration:verify"],
    ["POST integrations/:id/sync", sync.POST, "integration:sync"],
    ["GET integrations/github/install", githubInstall.GET, "integration:create"],
    ["PUT integrations/:id/departed", departed.PUT, "integration:create"],
    ["GET integrations/google/start", googleStart.GET, "integration:create"],
  ] as const)("%s", (_name, handler, action) => {
    expect([...(rolesOf(handler) as readonly string[])].sort()).toEqual(allowed(action).sort());
  });

  it("GET integrations/github/callback needs a session; the org role is checked from the signed state", () => {
    expect(rolesOf(githubCallback.GET)).toBe("signed-in");
    expect(rolesOf(googleCallback.GET)).toBe("signed-in");
  });
});

describe("GitHub App settings", () => {
  const base = { DATABASE_URL: "postgres://x@localhost/x", BETTER_AUTH_URL: "http://localhost:3000", BETTER_AUTH_SECRET: "s".repeat(40) };

  it("needs the slug, client id and client secret together", () => {
    expect(() => parseEnv({ ...base, GITHUB_APP_SLUG: "assay-dev" })).toThrow(/GITHUB_APP_SLUG/);
    expect(parseEnv({ ...base, GITHUB_APP_SLUG: "assay-dev", GITHUB_APP_CLIENT_ID: "Iv1.x", GITHUB_APP_CLIENT_SECRET: "y" }).GITHUB_APP_SLUG).toBe("assay-dev");
    expect(() => parseEnv({ ...base, GITHUB_APP_WEBHOOK_SECRET: "short" })).toThrow(/WEBHOOK_SECRET/);
  });
});

describe("Google Workspace settings", () => {
  const base = { DATABASE_URL: "postgres://x@localhost/x", BETTER_AUTH_URL: "http://localhost:3000", BETTER_AUTH_SECRET: "s".repeat(40) };

  it("needs both client values, and a KMS key to seal tokens outside e2e", () => {
    expect(() => parseEnv({ ...base, ASSAY_GOOGLE_WORKSPACE_CLIENT_ID: "cid" })).toThrow(/or neither/);
    expect(() => parseEnv({ ...base, ASSAY_GOOGLE_WORKSPACE_CLIENT_ID: "cid", ASSAY_GOOGLE_WORKSPACE_CLIENT_SECRET: "cs" })).toThrow(/ASSAY_KMS_KEY_ID/);
    expect(parseEnv({ ...base, ASSAY_GOOGLE_WORKSPACE_CLIENT_ID: "cid", ASSAY_GOOGLE_WORKSPACE_CLIENT_SECRET: "cs", ASSAY_KMS_KEY_ID: "alias/assay-secrets" }).ASSAY_KMS_REGION).toBe("ap-south-1");
  });
});

describe("AWS settings", () => {
  const base = { DATABASE_URL: "postgres://x@localhost/x", BETTER_AUTH_URL: "http://localhost:3000", BETTER_AUTH_SECRET: "s".repeat(40) };

  it("refuses the fake STS outside the e2e run", () => {
    expect(() => parseEnv({ ...base, ASSAY_AWS_FAKE: "1" })).toThrow(/ASSAY_AWS_FAKE/);
    expect(parseEnv({ ...base, ASSAY_AWS_FAKE: "1", ASSAY_E2E: "1" }).ASSAY_AWS_FAKE).toBe("1");
  });

  it("keeps the folder evidence store out of production", () => {
    const prod = { ...base, NODE_ENV: "production", EMAIL_TRANSPORT: "resend", RESEND_API_KEY: "re_x", EMAIL_FROM: "a@example.com" };
    expect(() => parseEnv({ ...prod, ASSAY_EVIDENCE_DIR: "/tmp/evidence" })).toThrow(/ASSAY_EVIDENCE_DIR/);
    expect(parseEnv({ ...base, ASSAY_EVIDENCE_DIR: "/tmp/evidence" }).ASSAY_EVIDENCE_DIR).toBe("/tmp/evidence");
    expect(parseEnv({ ...prod, ASSAY_EVIDENCE_DIR: "/tmp/evidence", ASSAY_E2E: "1" }).ASSAY_EVIDENCE_DIR).toBe("/tmp/evidence");
  });

  it("only accepts an IAM role ARN as our principal", () => {
    expect(() => parseEnv({ ...base, ASSAY_AWS_PRINCIPAL_ARN: "*" })).toThrow(/ASSAY_AWS_PRINCIPAL_ARN/);
    expect(parseEnv({ ...base, ASSAY_AWS_PRINCIPAL_ARN: "arn:aws:iam::123456789012:role/assay-worker" })).toMatchObject({
      ASSAY_AWS_REGION: "us-east-1",
    });
  });
});
