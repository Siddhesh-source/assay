import { closeTenantPool, documents, integrations, newId, orgProfiles, orgs, users, withTenant } from "@assay/db";
import { startTestDatabase, type TestDatabase } from "@assay/db/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getPolicy, getProfile, listPolicies } from "./policies";

let testDb: TestDatabase;

beforeAll(async () => {
  testDb = await startTestDatabase();
  process.env.DATABASE_URL = testDb.appUrl;
});
afterAll(async () => {
  await closeTenantPool();
  await testDb?.stop();
});

async function org() {
  const id = newId();
  await testDb.db.insert(orgs).values({ id, name: "Org", slug: `org-${id.slice(-12)}` });
  return id;
}

const sections = [{ heading: "Backups", body_md: "We back up databases daily [E1]." }];
const citations = [{ id: "E1", summary: "AWS-08 passed on 2 RDS instances; retention 7 days.", source: { kind: "test", testId: "AWS-08", status: "pass", evidenceId: null, seq: null } }];

describe("policies read model", () => {
  it("lists all 12 with status, latest and approved versions", async () => {
    const orgId = await org();
    const userId = newId();
    await testDb.db.insert(users).values({ id: userId, email: `${userId}@example.com`, name: "Priya" });
    await withTenant(orgId, (tx) =>
      tx.insert(documents).values([
        { id: newId(), orgId, kind: "policy", policyKey: "business-continuity", title: "Backup", version: 1, body: "", status: "approved", author: "agent", sections, citations, approvedBy: userId, approvedAt: new Date() },
        { id: newId(), orgId, kind: "policy", policyKey: "business-continuity", title: "Backup", version: 2, body: "", status: "draft", author: "human", createdBy: userId, sections, citations },
        { id: newId(), orgId, kind: "policy", policyKey: "encryption", title: "Encryption", version: 1, body: "", status: "failed", author: "agent", error: "The draft kept naming tools the evidence doesn't show." },
      ]),
    );
    const list = await listPolicies(orgId);
    expect(list).toHaveLength(12);
    expect(list.find((p) => p.key === "business-continuity")).toMatchObject({ status: "draft", latestVersion: 2, approvedVersion: 1 });
    expect(list.find((p) => p.key === "encryption")).toMatchObject({ status: "failed", approvedVersion: null });
    expect(list.find((p) => p.key === "access-control")).toMatchObject({ status: "not_drafted", latestVersion: null });

    const detail = await getPolicy(orgId, "business-continuity");
    expect(detail?.versions.map((v) => [v.version, v.status, v.author])).toEqual([[2, "draft", "human"], [1, "approved", "agent"]]);
    expect(detail?.current).toMatchObject({ version: 2, createdBy: `${userId}@example.com`, sections, citations });
    expect((await getPolicy(orgId, "business-continuity", 1))?.current).toMatchObject({ version: 1, status: "approved", approvedBy: `${userId}@example.com` });
    expect(await getPolicy(orgId, "business-continuity", 9)).toBeNull();
    expect(await getPolicy(orgId, "not-a-policy")).toBeNull();
    expect((await getPolicy(orgId, "access-control"))?.current).toBeNull();
    // Another org sees none of it.
    expect((await listPolicies(await org())).every((p) => p.status === "not_drafted")).toBe(true);
  });

  it("returns the profile with a stack suggested from active integrations", async () => {
    const orgId = await org();
    expect(await getProfile(orgId)).toEqual({ headcount: null, stack: [], suggestedStack: [], updatedAt: null });
    await withTenant(orgId, async (tx) => {
      await tx.insert(integrations).values([
        { id: newId(), orgId, kind: "github", externalRef: newId(), status: "active" },
        { id: newId(), orgId, kind: "aws", externalRef: newId(), status: "active" },
        { id: newId(), orgId, kind: "google", externalRef: newId(), status: "revoked" },
      ]);
      await tx.insert(orgProfiles).values({ orgId, headcount: 18, stack: ["AWS", "GitHub", "Linear"] });
    });
    expect(await getProfile(orgId)).toMatchObject({ headcount: 18, stack: ["AWS", "GitHub", "Linear"], suggestedStack: ["AWS", "GitHub"] });
  });
});
