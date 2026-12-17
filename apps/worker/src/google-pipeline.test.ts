import { createMemoryKeyService, emailHash, sealSecret } from "@assay/connectors";
import { closeTenantPool, evidence, findings, integrations, newId, orgs, testRuns, withTenant } from "@assay/db";
import { createBoss, ensureQueues } from "@assay/db/queue";
import { startTestDatabase, type TestDatabase } from "@assay/db/testing";
import { createMemoryStorage, verifyChain } from "@assay/ledger";
import type { PgBoss } from "pg-boss";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { syncGoogle } from "./google-sync";
import { runTests } from "./test-run";

let testDb: TestDatabase;
let boss: PgBoss;
const storage = createMemoryStorage();
const keys = createMemoryKeyService();
const google = { clientId: "cid", clientSecret: "cs" };
const now = new Date("2026-12-17T08:00:00Z");

beforeAll(async () => {
  testDb = await startTestDatabase();
  process.env.DATABASE_URL = testDb.appUrl;
  boss = createBoss(testDb.appUrl, "worker");
  boss.on("error", (error) => console.error(error));
  await boss.start();
  await ensureQueues(boss);
});
afterAll(async () => {
  await boss?.stop({ graceful: false });
  await closeTenantPool();
  await testDb?.stop();
});

/** Google: the refresh token "1//good" works, "1//revoked" doesn't; a directory of three people. */
const fakeGoogle: typeof fetch = async (input, init) => {
  const url = String(input);
  if (url === "https://oauth2.googleapis.com/token") {
    const form = new URLSearchParams(String(init?.body));
    return form.get("refresh_token") === "1//good" ? Response.json({ access_token: "ya29.fresh" }) : Response.json({ error: "invalid_grant" }, { status: 400 });
  }
  expect(new Headers(init?.headers).get("authorization")).toBe("Bearer ya29.fresh");
  const user = (email: string, extra: object) => ({ primaryEmail: email, creationTime: "2025-01-01T00:00:00Z", lastLoginTime: "2026-12-10T00:00:00Z", isEnrolledIn2Sv: true, ...extra });
  return Response.json({ users: [user("amy@acme.com", { isAdmin: true }), user("bo@acme.com", { isEnrolledIn2Sv: false }), user("left@acme.com", {})] });
};

async function seed(refreshToken: string) {
  const orgId = newId();
  const integrationId = newId();
  await testDb.db.insert(orgs).values({ id: orgId, name: "Org", slug: `org-${orgId.slice(-12)}` });
  const wrappedSecret = await sealSecret(keys, refreshToken, { orgId, integrationId });
  await withTenant(orgId, (tx) =>
    tx.insert(integrations).values({
      id: integrationId,
      orgId,
      kind: "google",
      externalRef: `C0${orgId.slice(-6)}`,
      status: "active",
      config: { customerId: `C0${orgId.slice(-6)}`, departed: [emailHash(orgId, "left@acme.com")] },
      wrappedSecret,
    }),
  );
  return { orgId, integrationId };
}

describe("sync.google then test.run", () => {
  it("records 4 Workspace runs whose evidence verifies, never storing an address or token", async () => {
    const job = await seed("1//good");
    const synced = await syncGoogle({ boss, storage, keys, google, fetch: fakeGoogle, now: () => now }, job);
    if ("skipped" in synced) throw new Error(synced.skipped);
    const result = await runTests({ boss, storage }, { ...job, snapshotId: synced.snapshotId });

    expect(result.statuses).toEqual({ "GW-01": "fail", "GW-02": "fail", "GW-03": "pass", "GW-04": "pass" });
    const rows = await withTenant(job.orgId, async (tx) => ({ runs: await tx.select().from(testRuns), records: await tx.select().from(evidence), open: await tx.select().from(findings) }));
    expect(rows.runs).toHaveLength(4);
    expect(rows.records).toHaveLength(4);
    expect(await verifyChain(job.orgId, { storage })).toMatchObject({ ok: true, head: { seq: 4n } });
    expect(rows.open.map((f) => f.testId).sort()).toEqual(["GW-01", "GW-02"]);
    expect(keys.decrypts).toContainEqual(job);

    const stored = [...storage.objects.entries()].filter(([k]) => k.startsWith(`org/${job.orgId}/`)).map(([, v]) => Buffer.from(v).toString());
    const text = stored.join("");
    expect(text).not.toContain("acme.com");
    expect(text).not.toContain("1//good");
    expect(text).not.toContain("ya29");
  });

  it("marks a revoked grant as error instead of retrying", async () => {
    const job = await seed("1//revoked");
    expect(await syncGoogle({ boss, storage, keys, google, fetch: fakeGoogle, now: () => now }, job)).toEqual({ skipped: "grant revoked" });
    const [row] = await withTenant(job.orgId, (tx) => tx.select().from(integrations));
    expect(row?.status).toBe("error");
  });

  it("can't open a token sealed for another integration", async () => {
    const job = await seed("1//good");
    const other = await seed("1//good");
    const [theirs] = await withTenant(other.orgId, (tx) => tx.select().from(integrations));
    await withTenant(job.orgId, (tx) => tx.update(integrations).set({ wrappedSecret: theirs?.wrappedSecret ?? null }));
    await expect(syncGoogle({ boss, storage, keys, google, fetch: fakeGoogle, now: () => now }, job)).rejects.toThrow();
  });
});
