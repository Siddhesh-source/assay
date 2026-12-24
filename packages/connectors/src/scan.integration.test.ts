import { createOrg, type Role } from "@assay/auth";
import { auditLog, closeTenantPool, integrations, newId, users, withTenant } from "@assay/db";
import { createBoss, ensureQueues } from "@assay/db/queue";
import { startTestDatabase, type TestDatabase } from "@assay/db/testing";
import { afterAll, beforeAll, expect, it } from "vitest";
import { requestScan, SCAN_EVERY_MS } from "./scan";

let testDb: TestDatabase;
let boss: ReturnType<typeof createBoss>;
let counter = 0;

beforeAll(async () => {
  testDb = await startTestDatabase();
  process.env.DATABASE_URL = testDb.appUrl;
  boss = createBoss(testDb.appUrl, "worker");
  await boss.start();
  await ensureQueues(boss);
}, 60_000);
afterAll(async () => {
  await boss?.stop({ graceful: false });
  await closeTenantPool();
  await testDb?.stop();
});

async function connected(values: Partial<typeof integrations.$inferInsert> = {}) {
  counter += 1;
  const userId = newId();
  await testDb.db.insert(users).values({ id: userId, email: `scan-${counter}@example.com`, name: "Owner" });
  const org = await createOrg({ userId, name: "Acme", slug: `scan-${counter}` });
  const integrationId = newId();
  await withTenant(org.id, (tx) => tx.insert(integrations).values({ id: integrationId, orgId: org.id, kind: "github", externalRef: newId(), status: "active", ...values }));
  const ask = (role: Role = "owner", now?: Date) => requestScan({ boss, actor: { userId, role }, orgId: org.id, integrationId, now });
  return { orgId: org.id, userId, integrationId, ask };
}
const audited = async (orgId: string) => (await withTenant(orgId, (tx) => tx.select().from(auditLog))).filter((a) => a.action === "integration.scan_requested").length;

it("queues one scan, however many times it is asked for", async () => {
  const { ask, orgId, integrationId } = await connected();
  const { jobId } = await ask();
  expect(jobId).toBeTruthy();
  const [job] = await boss.findJobs("sync.github", { id: jobId ?? "" });
  expect(job?.data).toEqual({ orgId, integrationId });
  expect(await Promise.all([ask(), ask("engineer"), ask()])).toEqual([{ jobId: null }, { jobId: null }, { jobId: null }]);
  expect(await audited(orgId)).toBe(1);
});

it("waits two minutes after the last scan", async () => {
  const last = new Date("2026-12-24T09:00:00Z");
  const { ask } = await connected({ lastSyncedAt: last });
  await expect(ask("owner", new Date(last.getTime() + SCAN_EVERY_MS - 1))).rejects.toMatchObject({ code: "rate_limited", status: 429 });
  expect((await ask("owner", new Date(last.getTime() + SCAN_EVERY_MS))).jobId).toBeTruthy();
});

it.each(["pending", "error", "revoked"] as const)("doesn't scan a system that is %s", async (status) => {
  const { ask, orgId } = await connected({ status });
  await expect(ask()).rejects.toMatchObject({ code: "integration_unverified" });
  expect(await audited(orgId)).toBe(0);
});

it("refuses auditors, malformed ids and another org's system", async () => {
  const mine = await connected();
  const theirs = await connected();
  await expect(mine.ask("auditor")).rejects.toMatchObject({ code: "forbidden" });
  const as = (integrationId: string) => requestScan({ boss, actor: { userId: mine.userId, role: "owner" }, orgId: mine.orgId, integrationId });
  await expect(as("nope")).rejects.toMatchObject({ code: "not_found" });
  await expect(as(theirs.integrationId)).rejects.toMatchObject({ code: "not_found" });
});
