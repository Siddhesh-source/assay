import { createOrg } from "@assay/auth";
import { auditLog, closeTenantPool, newId, users, withTenant } from "@assay/db";
import { startTestDatabase, type TestDatabase } from "@assay/db/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { awsStackLink, listIntegrations, registerAwsIntegration, verifyAwsIntegration } from "./integration";
import type { AwsSts } from "./sts";

let testDb: TestDatabase;
let counter = 0;

beforeAll(async () => {
  testDb = await startTestDatabase();
  process.env.DATABASE_URL = testDb.appUrl;
});
afterAll(async () => {
  await closeTenantPool();
  await testDb?.stop();
});

async function makeOrg() {
  counter += 1;
  const userId = newId();
  await testDb.db.insert(users).values({ id: userId, email: `owner-${counter}@example.com`, name: "Owner" });
  const org = await createOrg({ userId, name: "Acme", slug: `acme-int-${counter}` });
  return { org, owner: { userId, role: "owner" as const } };
}

/** STS that accepts exactly one (role, external ID) pair, like a deployed stack. */
const deployedStack = (roleArn: string, externalId: string, account: string): AwsSts => ({
  async assumeRole(input) {
    if (input.roleArn !== roleArn || input.externalId !== externalId) throw Object.assign(new Error("x"), { name: "AccessDenied" });
    return { accessKeyId: "a", secretAccessKey: "b", sessionToken: "c" };
  },
  callerAccount: async () => account,
});
const nothingDeployed: AwsSts = deployedStack("none", "none", "none");

const auditActions = async (orgId: string) =>
  (await withTenant(orgId, (tx) => tx.select().from(auditLog))).map((a) => a.action);

describe("AWS integrations", () => {
  it("registers pending with a 64-hex external ID and the derived role ARN", async () => {
    const { org, owner } = await makeOrg();
    const integration = await registerAwsIntegration({ actor: owner, orgId: org.id, accountId: "1234-5678-9012" });
    expect(integration).toMatchObject({
      kind: "aws",
      accountId: "123456789012",
      status: "pending",
      roleArn: "arn:aws:iam::123456789012:role/AssayReadOnly",
    });
    expect(integration.externalId).toMatch(/^[0-9a-f]{64}$/);
    expect(await auditActions(org.id)).toEqual(["org.created", "integration.registered"]);
  });

  it("is idempotent per account: the external ID stays stable", async () => {
    const { org, owner } = await makeOrg();
    const first = await registerAwsIntegration({ actor: owner, orgId: org.id, accountId: "111111111111" });
    const again = await registerAwsIntegration({ actor: owner, orgId: org.id, accountId: "111111111111" });
    expect(again).toEqual(first);
    expect(await listIntegrations(org.id)).toHaveLength(1);
  });

  it("gives each org its own external ID for the same account", async () => {
    const a = await makeOrg();
    const b = await makeOrg();
    const inA = await registerAwsIntegration({ actor: a.owner, orgId: a.org.id, accountId: "222222222222" });
    const inB = await registerAwsIntegration({ actor: b.owner, orgId: b.org.id, accountId: "222222222222" });
    expect(inA.externalId).not.toBe(inB.externalId);
  });

  it("rejects bad account IDs and roles without integration:create", async () => {
    const { org, owner } = await makeOrg();
    await expect(registerAwsIntegration({ actor: owner, orgId: org.id, accountId: "12345" })).rejects.toMatchObject({ code: "invalid_input" });
    for (const role of ["engineer", "auditor"] as const) {
      await expect(
        registerAwsIntegration({ actor: { userId: owner.userId, role }, orgId: org.id, accountId: "333333333333" }),
      ).rejects.toMatchObject({ code: "forbidden" });
    }
  });

  it("stays pending with the reason when the stack isn't there, then turns active", async () => {
    const { org, owner } = await makeOrg();
    const reg = await registerAwsIntegration({ actor: owner, orgId: org.id, accountId: "444444444444" });
    const failed = await verifyAwsIntegration({ actor: owner, orgId: org.id, integrationId: reg.id }, nothingDeployed);
    expect(failed).toMatchObject({ status: "pending", lastError: { code: "assume_denied" } });

    const sts = deployedStack(reg.roleArn ?? "", reg.externalId ?? "", "444444444444");
    const ok = await verifyAwsIntegration({ actor: owner, orgId: org.id, integrationId: reg.id }, sts);
    expect(ok).toMatchObject({ status: "active", lastError: null });
    expect(ok.verifiedAt).not.toBeNull();
    expect(ok.externalId).toBe(reg.externalId);

    const broken = await verifyAwsIntegration({ actor: owner, orgId: org.id, integrationId: reg.id }, nothingDeployed);
    expect(broken).toMatchObject({ status: "error", verifiedAt: ok.verifiedAt, lastError: { code: "assume_denied" } });
    expect(await auditActions(org.id)).toEqual([
      "org.created",
      "integration.registered",
      "integration.verify_failed",
      "integration.verified",
      "integration.verify_failed",
    ]);
  });

  it("can't see or verify another org's integration", async () => {
    const a = await makeOrg();
    const b = await makeOrg();
    const reg = await registerAwsIntegration({ actor: a.owner, orgId: a.org.id, accountId: "555555555555" });
    expect(await listIntegrations(b.org.id)).toEqual([]);
    await expect(
      verifyAwsIntegration({ actor: b.owner, orgId: b.org.id, integrationId: reg.id }, nothingDeployed),
    ).rejects.toMatchObject({ code: "not_found" });
    await expect(
      verifyAwsIntegration({ actor: b.owner, orgId: b.org.id, integrationId: "not-a-uuid" }, nothingDeployed),
    ).rejects.toMatchObject({ code: "not_found" });
  });
});

describe("awsStackLink", () => {
  it("prefills the external ID and our principal in a quick-create link", () => {
    const url = new URL(
      awsStackLink("e".repeat(64), {
        templateUrl: "https://assay-public.s3.amazonaws.com/aws-role.yaml",
        principalArn: "arn:aws:iam::000000000000:role/assay-worker",
        region: "us-east-1",
      }),
    );
    expect(url.host).toBe("us-east-1.console.aws.amazon.com");
    const params = new URLSearchParams(url.hash.split("?")[1]);
    expect(Object.fromEntries(params)).toEqual({
      templateURL: "https://assay-public.s3.amazonaws.com/aws-role.yaml",
      stackName: "AssayReadOnly",
      param_ExternalId: "e".repeat(64),
      param_AssayPrincipalArn: "arn:aws:iam::000000000000:role/assay-worker",
    });
  });
});
