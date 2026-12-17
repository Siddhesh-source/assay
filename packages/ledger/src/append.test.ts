import { closeTenantPool, evidence, integrations, newId, orgs, testRuns, withTenant } from "@assay/db";
import { startTestDatabase, type TestDatabase } from "@assay/db/testing";
import { asc, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { appendEvidence } from "./append";
import { genesisHash, recordHash, sha256 } from "./hash";
import { createMemoryStorage } from "./storage";

let testDb: TestDatabase;

beforeAll(async () => {
  testDb = await startTestDatabase();
  process.env.DATABASE_URL = testDb.appUrl;
});
afterAll(async () => {
  await closeTenantPool();
  await testDb?.stop();
});

async function seedRun() {
  const orgId = newId();
  const integrationId = newId();
  const testRunId = newId();
  await testDb.db.insert(orgs).values({ id: orgId, name: "Ledger", slug: `ledger-${orgId.slice(-12)}` });
  await withTenant(orgId, async (tx) => {
    await tx.insert(integrations).values({ id: integrationId, orgId, kind: "aws", externalRef: newId() });
    await tx.insert(testRuns).values({
      id: testRunId, orgId, integrationId, testId: "AWS-01", testVersion: 1, status: "pass",
      startedAt: new Date(), finishedAt: new Date(), summary: {},
    });
  });
  return { orgId, testRunId };
}

const chain = (orgId: string) =>
  withTenant(orgId, (tx) => tx.select().from(evidence).where(eq(evidence.orgId, orgId)).orderBy(asc(evidence.seq)));

describe("appendEvidence", () => {
  it(
    "10,000 appends from 20 concurrent writers give a gapless seq and a chain that recomputes",
    async () => {
      const { orgId, testRunId } = await seedRun();
      const storage = createMemoryStorage();
      const recordedAt = new Date("2026-12-17T00:00:00Z");
      await Promise.all(
        Array.from({ length: 20 }, async (_, writer) => {
          for (let i = 0; i < 500; i++) {
            await withTenant(orgId, (tx) => appendEvidence(tx, { orgId, testRunId, payload: { writer, i }, recordedAt }, storage));
          }
        }),
      );

      const rows = await chain(orgId);
      expect(rows).toHaveLength(10_000);
      let prev: Uint8Array = genesisHash(orgId);
      rows.forEach((row, index) => {
        expect(row.seq).toBe(BigInt(index + 1));
        expect(Buffer.compare(row.prevHash, prev)).toBe(0);
        expect(Buffer.compare(row.hash, recordHash(prev, row.payloadSha256, row))).toBe(0);
        prev = row.hash;
      });
      expect(storage.objects.size).toBe(10_000);
    },
    300_000,
  );

  it("stores an identical payload once but appends a record each time: the time is evidence too", async () => {
    const { orgId, testRunId } = await seedRun();
    const storage = createMemoryStorage();
    const payload = { test: "AWS-01", version: 1, results: [{ resource: "root", status: "pass" }] };
    const first = await withTenant(orgId, (tx) => appendEvidence(tx, { orgId, testRunId, payload, recordedAt: new Date("2026-12-17T10:00:00Z") }, storage));
    // Same value, different key order: canonical JSON makes it the same payload.
    const reordered = { results: [{ status: "pass", resource: "root" }], version: 1, test: "AWS-01" };
    const second = await withTenant(orgId, (tx) => appendEvidence(tx, { orgId, testRunId, payload: reordered, recordedAt: new Date("2026-12-17T11:00:00Z") }, storage));

    expect([first.seq, second.seq]).toEqual([1n, 2n]);
    expect(storage.objects.size).toBe(1);
    const rows = await chain(orgId);
    expect(rows[0]?.payloadKey).toBe(rows[1]?.payloadKey);
    expect(rows[0]?.payloadKey).toBe(`org/${orgId}/evidence/${sha256(Buffer.from(storage.objects.values().next().value ?? [])).toString("hex")}.json`);
    expect(Buffer.compare(first.hash, second.hash)).not.toBe(0);
  });

  it("keeps each org's chain separate", async () => {
    const a = await seedRun();
    const b = await seedRun();
    const storage = createMemoryStorage();
    await withTenant(a.orgId, (tx) => appendEvidence(tx, { ...a, payload: { n: 1 }, recordedAt: new Date() }, storage));
    const inB = await withTenant(b.orgId, (tx) => appendEvidence(tx, { ...b, payload: { n: 1 }, recordedAt: new Date() }, storage));
    expect(inB.seq).toBe(1n);
    expect(storage.objects.size).toBe(2); // keys are per org, even for identical payloads
  });

  it("can't be rewritten: UPDATE and DELETE on evidence fail for app_user", async () => {
    const { orgId, testRunId } = await seedRun();
    await withTenant(orgId, (tx) => appendEvidence(tx, { orgId, testRunId, payload: {}, recordedAt: new Date() }, createMemoryStorage()));
    const code = (e: unknown) => (e as { cause?: { code?: string } }).cause?.code;
    await expect(withTenant(orgId, (tx) => tx.execute(sql`update evidence set recorded_at = now()`))).rejects.toSatisfy((e) => code(e) === "42501");
    await expect(withTenant(orgId, (tx) => tx.execute(sql`delete from evidence`))).rejects.toSatisfy((e) => code(e) === "42501");
  });
});
