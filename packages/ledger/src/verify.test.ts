import { closeTenantPool, evidence, integrations, newId, orgs, testRuns, withTenant } from "@assay/db";
import { asc } from "drizzle-orm";
import { startTestDatabase, type TestDatabase } from "@assay/db/testing";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { appendEvidence } from "./append";
import { createMemoryStorage } from "./storage";
import { chainLength, verifyChain } from "./verify";

let testDb: TestDatabase;

beforeAll(async () => {
  testDb = await startTestDatabase();
  process.env.DATABASE_URL = testDb.appUrl;
});
afterAll(async () => {
  await closeTenantPool();
  await testDb?.stop();
});

/** An org with `n` records, written as app_user like the worker would. */
async function chainOf(n: number) {
  const orgId = newId();
  const integrationId = newId();
  const testRunId = newId();
  const storage = createMemoryStorage();
  await testDb.db.insert(orgs).values({ id: orgId, name: "Verify", slug: `verify-${orgId.slice(-12)}` });
  await withTenant(orgId, async (tx) => {
    await tx.insert(integrations).values({ id: integrationId, orgId, kind: "aws", externalRef: newId() });
    await tx.insert(testRuns).values({
      id: testRunId, orgId, integrationId, testId: "AWS-01", testVersion: 1, status: "pass",
      startedAt: new Date(), finishedAt: new Date(), summary: {},
    });
  });
  for (let i = 1; i <= n; i++) {
    await withTenant(orgId, (tx) => appendEvidence(tx, { orgId, testRunId, payload: { i }, recordedAt: new Date(Date.UTC(2026, 11, 17, 0, 0, i)) }, storage));
  }
  const rows = await withTenant(orgId, (tx) => tx.select({ key: evidence.payloadKey }).from(evidence).orderBy(asc(evidence.seq)));
  return { orgId, storage, keys: rows.map((r) => r.key) };
}

/** Tampering as the table owner: the thing the chain exists to catch. app_user can't do this at all. */
async function asOwner(orgId: string, statement: string, values: unknown[] = []) {
  const client = new pg.Client({ connectionString: testDb.migratorUrl });
  await client.connect();
  try {
    await client.query("begin");
    await client.query("select set_config('app.org_id', $1, true)", [orgId]);
    await client.query(statement, values);
    await client.query("commit");
  } finally {
    await client.end();
  }
}

describe("verifyChain", () => {
  it("verifies an untouched chain across page boundaries and returns its head", async () => {
    const { orgId, storage } = await chainOf(2_345);
    const result = await verifyChain(orgId, { storage });
    expect(result).toMatchObject({ ok: true, head: { seq: 2345n } });
  }, 120_000);

  it("reports progress record by record, in order, up to the break", async () => {
    const { orgId, storage, keys } = await chainOf(12);
    expect(await chainLength(orgId)).toBe(12n);
    const seen: bigint[] = [];
    await verifyChain(orgId, { storage, onProgress: (seq) => seen.push(seq) });
    expect(seen).toEqual(Array.from({ length: 12 }, (_, i) => BigInt(i + 1)));

    const key = keys[7] ?? "";
    storage.objects.set(key, Buffer.from('{"i":0}'));
    const upToBreak: bigint[] = [];
    expect(await verifyChain(orgId, { storage, onProgress: (seq) => upToBreak.push(seq) })).toMatchObject({ ok: false, brokenAt: 8n });
    expect(upToBreak.at(-1)).toBe(7n);
  });

  it("verifies an empty chain", async () => {
    expect(await verifyChain(newId(), { storage: createMemoryStorage() })).toEqual({ ok: true, head: null });
  });

  it("reports exactly the seq whose stored payload changed by one byte", async () => {
    const { orgId, storage, keys } = await chainOf(30);
    const key = keys[16] ?? "";
    const body = Buffer.from(storage.objects.get(key) ?? []);
    body[body.length - 2] = (body[body.length - 2] ?? 0) ^ 1;
    storage.objects.set(key, body);
    expect(await verifyChain(orgId, { storage })).toEqual({ ok: false, brokenAt: 17n, reason: "Its stored payload has changed since it was recorded." });
  });

  it("reports a missing payload", async () => {
    const { orgId, storage, keys } = await chainOf(5);
    storage.objects.delete(keys[2] ?? "");
    expect(await verifyChain(orgId, { storage })).toMatchObject({ ok: false, brokenAt: 3n, reason: "Its stored payload is missing." });
  });

  it("reports an edited record at that seq", async () => {
    const { orgId, storage } = await chainOf(6);
    await asOwner(orgId, "update evidence set recorded_at = recorded_at + interval '1 hour' where seq = 4");
    expect(await verifyChain(orgId, { storage })).toMatchObject({ ok: false, brokenAt: 4n, reason: expect.stringContaining("was edited") });
  });

  it("reports a deleted record as a gap", async () => {
    const { orgId, storage } = await chainOf(6);
    await asOwner(orgId, "delete from evidence where seq = 3");
    expect(await verifyChain(orgId, { storage })).toMatchObject({ ok: false, brokenAt: 3n, reason: expect.stringContaining("missing") });
  });

  it("reports a rewritten tail whose first record no longer links back", async () => {
    const { orgId, storage } = await chainOf(6);
    await asOwner(orgId, "update evidence set prev_hash = $1 where seq = 5", [Buffer.alloc(32)]);
    expect(await verifyChain(orgId, { storage })).toMatchObject({ ok: false, brokenAt: 5n, reason: expect.stringContaining("link to the previous record") });
  });

  it("verifies from the middle with fromSeq, and still catches what's after it", async () => {
    const { orgId, storage, keys } = await chainOf(10);
    expect(await verifyChain(orgId, { storage, fromSeq: 6n })).toMatchObject({ ok: true, head: { seq: 10n } });
    storage.objects.delete(keys[1] ?? ""); // seq 2, before fromSeq: not this run's business
    storage.objects.delete(keys[7] ?? "");
    expect(await verifyChain(orgId, { storage, fromSeq: 6n })).toMatchObject({ ok: false, brokenAt: 8n });
  });
});
