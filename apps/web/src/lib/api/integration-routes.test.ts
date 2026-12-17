// @vitest-environment node
import { can, ROLES, type Action } from "@assay/auth";
import { describe, expect, it } from "vitest";
import * as list from "../../app/api/v1/orgs/[org]/integrations/route";
import * as register from "../../app/api/v1/orgs/[org]/integrations/aws/route";
import * as verify from "../../app/api/v1/orgs/[org]/integrations/[id]/verify/route";
import { parseEnv } from "../server/env";
import { ROUTE_ACCESS, type RouteAccess } from "./define-route";

const rolesOf = (handler: unknown) => (handler as { [ROUTE_ACCESS]: RouteAccess })[ROUTE_ACCESS];
const allowed = (action: Action) => ROLES.filter((r) => can(r, action));

describe("integration routes follow the permission map", () => {
  it.each([
    ["GET integrations", list.GET, "integration:read"],
    ["POST integrations/aws", register.POST, "integration:create"],
    ["POST integrations/:id/verify", verify.POST, "integration:verify"],
  ] as const)("%s", (_name, handler, action) => {
    expect([...(rolesOf(handler) as readonly string[])].sort()).toEqual(allowed(action).sort());
  });
});

describe("AWS settings", () => {
  const base = { DATABASE_URL: "postgres://x@localhost/x", BETTER_AUTH_URL: "http://localhost:3000", BETTER_AUTH_SECRET: "s".repeat(40) };

  it("refuses the fake STS outside the e2e run", () => {
    expect(() => parseEnv({ ...base, ASSAY_AWS_FAKE: "1" })).toThrow(/ASSAY_AWS_FAKE/);
    expect(parseEnv({ ...base, ASSAY_AWS_FAKE: "1", ASSAY_E2E: "1" }).ASSAY_AWS_FAKE).toBe("1");
  });

  it("only accepts an IAM role ARN as our principal", () => {
    expect(() => parseEnv({ ...base, ASSAY_AWS_PRINCIPAL_ARN: "*" })).toThrow(/ASSAY_AWS_PRINCIPAL_ARN/);
    expect(parseEnv({ ...base, ASSAY_AWS_PRINCIPAL_ARN: "arn:aws:iam::123456789012:role/assay-worker" })).toMatchObject({
      ASSAY_AWS_REGION: "us-east-1",
    });
  });
});
