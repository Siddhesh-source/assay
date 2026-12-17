import { chainHeads, closeTenantPool, integrations, newId, orgs, testRuns, withTenant } from "@assay/db";
import { startTestDatabase, type TestDatabase } from "@assay/db/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { appendEvidence } from "./append";
import { publishChainHead } from "./heads";
import { createMemoryStorage } from "./storage";

let testDb: TestDatabase;
const storage = createMemoryStorage();
const today = new Date().toISOString().slice(0, 10);

beforeAll(async () => {
  testDb = await startTestDatabase();
  process.env.DATABASE_URL = testDb.appUrl;
});
afterAll(async () => {
  await closeTenantPool();
  await testDb?.stop();
});

async function org() {
  const orgId = newId();
  const integrationId = newId();
  const testRunId = newId();
  await testDb.db.insert(orgs).values({ id: orgId, name: "Heads", slug: `heads-${orgId.slice(-12)}` });
  await withTenant(orgId, async (tx) => {
    await tx.insert(integrations).values({ id: integrationId, orgId, kind: "aws", externalRef: newId() });
    await tx.insert(testRuns).values({
      id: testRunId, orgId, integrationId, testId: "AWS-01", testVersion: 1, status: "pass",
      startedAt: new Date(), finishedAt: new Date(), summary: {},
    });
  });
  const append = (i: number) => withTenant(orgId, (tx) => appendEvidence(tx, { orgId, testRunId, payload: { i }, recordedAt: new Date() }, storage));
  const heads = () => withTenant(orgId, (tx) => tx.select().from(chainHeads));
  return { orgId, append, heads };
}

describe("publishChainHead", () => {
  it("publishes the last record of the day, once; a later append never moves it", async () => {
    const { orgId, append, heads } = await org();
    await append(1);
    const last = await append(2);

    const head = await publishChainHead(orgId, today);
    expect(head).toEqual({ date: today, seq: 2n, hash: last.hash });

    await append(3);
    expect(await publishChainHead(orgId, today)).toEqual(head);
    expect(await heads()).toHaveLength(1);
  });

  it("publishes nothing for an org with no evidence, or for a day before its first record", async () => {
    const empty = await org();
    expect(await publishChainHead(empty.orgId, today)).toBeNull();
    expect(await empty.heads()).toEqual([]);

    const later = await org();
    await later.append(1);
    expect(await publishChainHead(later.orgId, "2020-01-01")).toBeNull();
  });

  it("stays one row when two publishes race", async () => {
    const { orgId, append, heads } = await org();
    await append(1);
    const results = await Promise.all(Array.from({ length: 5 }, () => publishChainHead(orgId, today)));
    expect(new Set(results.map((r) => r?.seq))).toEqual(new Set([1n]));
    expect(await heads()).toHaveLength(1);
  });

  it("refuses a malformed date", async () => {
    await expect(publishChainHead(newId(), "17/12/2026")).rejects.toThrow("not a yyyy-mm-dd date");
  });
});
