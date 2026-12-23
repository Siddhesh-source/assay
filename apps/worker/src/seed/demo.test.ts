import { closeTenantPool, listSweepTargets } from "@assay/db";
import { startTestDatabase, type TestDatabase } from "@assay/db/testing";
import { createMemoryStorage, verifyChain } from "@assay/ledger";
import { getPublicTrust } from "@assay/trust";
import { getReadiness } from "@assay/views";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DEMO_SLUG, seedDemo } from "./demo";
import { assertLocal } from "./guard";

let testDb: TestDatabase;
beforeAll(async () => {
  testDb = await startTestDatabase();
  process.env.DATABASE_URL = testDb.appUrl;
});
afterAll(async () => {
  await closeTenantPool();
  await testDb?.stop();
});

describe("seedDemo", () => {
  it("builds two weeks of history that verifies, and never overwrites it", async () => {
    const storage = createMemoryStorage();
    const now = new Date();
    const deps = { storage, models: null, ownerEmail: "Me@Example.com", now };
    const { orgId } = await seedDemo(deps);
    expect(await verifyChain(orgId, { storage })).toMatchObject({ ok: true, head: { seq: 112n } });
    expect(await getReadiness(orgId, now)).toMatchObject({ controls: { passing: 5, total: 8 }, openFindings: 3, evidenceDays: 14 });
    expect(await getPublicTrust(DEMO_SLUG)).toMatchObject({ controls: { total: 8 }, verified: { chainHead: { seq: "112" } } });
    // The worker must never try to reach the made-up account.
    expect(await listSweepTargets()).toEqual([]);
    await expect(seedDemo(deps)).rejects.toMatchObject({ code: "slug_taken" });
  });
});

describe("assertLocal", () => {
  it("refuses a remote database and production", () => {
    expect(() => assertLocal("postgres://a@localhost:54329/x", undefined)).not.toThrow();
    expect(() => assertLocal("postgres://a@db.example.com/x", undefined)).toThrow("local development database");
    expect(() => assertLocal("postgres://a@localhost/x", "production")).toThrow("local development database");
    expect(() => assertLocal(undefined, undefined)).toThrow("isn't set");
  });
});
