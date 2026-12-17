import { createOrg } from "@assay/auth";
import { auditLog, closeTenantPool, integrations, newId, users, withTenant } from "@assay/db";
import { startTestDatabase, type TestDatabase } from "@assay/db/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { setDepartedPeople } from "./integration";
import { emailHash } from "./snapshot";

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

async function setup(kind: "google" | "aws" = "google") {
  counter += 1;
  const userId = newId();
  await testDb.db.insert(users).values({ id: userId, email: `gw-owner-${counter}@example.com`, name: "Owner" });
  const org = await createOrg({ userId, name: "Acme", slug: `acme-gw-${counter}` });
  const integrationId = newId();
  await withTenant(org.id, (tx) =>
    tx.insert(integrations).values({ id: integrationId, orgId: org.id, kind, externalRef: kind === "google" ? "C0abc" : "123456789012", status: "active", config: { customerId: "C0abc" } }),
  );
  return { org, owner: { userId, role: "owner" as const }, integrationId };
}

describe("departed people", () => {
  it("stores only salted hashes, deduplicated, and audits the count", async () => {
    const { org, owner, integrationId } = await setup();
    expect(await setDepartedPeople({ actor: owner, orgId: org.id, integrationId, emails: ["Ivy@Acme.com", "ivy@acme.com", "zed@acme.com"] })).toEqual({ count: 2 });
    const [row] = await withTenant(org.id, (tx) => tx.select().from(integrations));
    expect(row?.config).toEqual({ customerId: "C0abc", departed: [emailHash(org.id, "ivy@acme.com"), emailHash(org.id, "zed@acme.com")].sort() });
    expect(JSON.stringify(row)).not.toContain("acme.com");
    const audit = await withTenant(org.id, (tx) => tx.select().from(auditLog));
    expect(audit.find((a) => a.action === "integration.departed_updated")?.details).toEqual({ kind: "google", count: 2 });
  });

  it("refuses other roles and non-Google integrations", async () => {
    const google = await setup();
    await expect(setDepartedPeople({ actor: { userId: google.owner.userId, role: "engineer" }, orgId: google.org.id, integrationId: google.integrationId, emails: [] })).rejects.toMatchObject({ code: "forbidden" });
    const aws = await setup("aws");
    await expect(setDepartedPeople({ actor: aws.owner, orgId: aws.org.id, integrationId: aws.integrationId, emails: ["a@b.co"] })).rejects.toMatchObject({ code: "not_found" });
  });
});
