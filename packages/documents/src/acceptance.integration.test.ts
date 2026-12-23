import { auditLog, closeTenantPool, documents, memberships, newId, orgs, users, withTenant } from "@assay/db";
import { startTestDatabase, type TestDatabase } from "@assay/db/testing";
import { getPolicyAcceptance } from "@assay/views";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, it } from "vitest";
import { acceptPolicy } from "./policies";

let testDb: TestDatabase;
beforeAll(async () => {
  testDb = await startTestDatabase();
  process.env.DATABASE_URL = testDb.appUrl;
});
afterAll(async () => {
  await closeTenantPool();
  await testDb?.stop();
});

const KEY = "encryption";
async function seed() {
  const orgId = newId();
  await testDb.db.insert(orgs).values({ id: orgId, name: "Acme", slug: `acme-${orgId.slice(-12)}` });
  const person = async (role: "owner" | "engineer" | "auditor") => {
    const userId = newId();
    await testDb.db.insert(users).values({ id: userId, email: `${userId}@example.com`, name: role });
    await withTenant(orgId, (tx) => tx.insert(memberships).values({ orgId, userId, role, accessExpiresAt: role === "auditor" ? new Date("2027-05-01") : null }));
    return { userId, role };
  };
  const [owner, engineer, auditor] = [await person("owner"), await person("engineer"), await person("auditor")];
  const add = (version: number, status: "draft" | "approved") => withTenant(orgId, (tx) => tx.insert(documents).values({ id: newId(), orgId, kind: "policy", policyKey: KEY, title: "Encryption", version, body: "", status }));
  return { orgId, owner, engineer, auditor, add };
}

it("records each person once, for the version in force, and asks again after a new approval", async () => {
  const { orgId, owner, engineer, auditor, add } = await seed();
  const accept = (actor: typeof owner, version: number) => acceptPolicy({ orgId, policyKey: KEY, version, actor });
  await add(1, "draft");
  await expect(accept(engineer, 1)).rejects.toMatchObject({ code: "policy_not_ready" });
  await add(2, "approved");
  await add(3, "draft");
  await expect(accept(engineer, 3)).rejects.toMatchObject({ code: "version_conflict" });
  await expect(accept(auditor, 2)).rejects.toMatchObject({ code: "forbidden" });
  await expect(acceptPolicy({ orgId, policyKey: "nope", version: 1, actor: owner })).rejects.toMatchObject({ code: "not_found" });

  expect(await accept(engineer, 2)).toEqual({ version: 2, created: true });
  expect(await accept(engineer, 2)).toEqual({ version: 2, created: false });
  expect(await getPolicyAcceptance(orgId, owner.userId)).toEqual({ [KEY]: { version: 2, accepted: 1, people: 2, mineAt: null } });
  expect((await getPolicyAcceptance(orgId, engineer.userId))[KEY]?.mineAt).toEqual(expect.any(String));
  expect(await withTenant(orgId, (tx) => tx.select().from(auditLog).where(eq(auditLog.action, "policy.accepted")))).toHaveLength(1);

  await add(4, "approved");
  expect(await getPolicyAcceptance(orgId, engineer.userId)).toEqual({ [KEY]: { version: 4, accepted: 0, people: 2, mineAt: null } });
  await accept(engineer, 4);
  await withTenant(orgId, (tx) => tx.delete(memberships).where(and(eq(memberships.orgId, orgId), eq(memberships.userId, engineer.userId))));
  expect(await getPolicyAcceptance(orgId, owner.userId)).toEqual({ [KEY]: { version: 4, accepted: 0, people: 1, mineAt: null } });
});
