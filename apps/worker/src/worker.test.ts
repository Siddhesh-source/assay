import { closeTenantPool, integrations, newId, orgs, withTenant } from "@assay/db";
import { createBoss, ensureQueues } from "@assay/db/queue";
import { createMemoryStorage } from "@assay/ledger";
import { startTestDatabase, type TestDatabase } from "@assay/db/testing";
import type { PgBoss } from "pg-boss";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runSweep } from "./sweep";
import { fanOutChainHeads, previousUtcDate } from "./ledger";
import { DIGEST_CRON, LEDGER_DAILY_CRON, startWorker, SWEEP_CRON } from "./worker";

let testDb: TestDatabase;
let boss: PgBoss;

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

async function seedOrg(integrationsToAdd: { kind: "aws" | "github"; status: "active" | "pending" }[]) {
  const orgId = newId();
  await testDb.db.insert(orgs).values({ id: orgId, name: "Org", slug: `org-${orgId.slice(-12)}` });
  const rows = integrationsToAdd.map((i) => ({ id: newId(), orgId, externalRef: newId(), ...i }));
  await withTenant(orgId, (tx) => tx.insert(integrations).values(rows));
  return rows;
}

const queuedFor = async (queue: "sync.aws" | "sync.github", integrationId: string) =>
  (await boss.findJobs(queue, { key: integrationId, queued: true })).length;

describe("hourly sweep", () => {
  it("enqueues one sync per active integration across orgs, and none for pending ones", async () => {
    const [awsA, pendingA] = await seedOrg([
      { kind: "aws", status: "active" },
      { kind: "aws", status: "pending" },
    ]);
    const [githubB] = await seedOrg([{ kind: "github", status: "active" }]);

    expect(await runSweep(boss)).toEqual({ targets: 2, enqueued: 2 });
    expect(await queuedFor("sync.aws", awsA?.id ?? "")).toBe(1);
    expect(await queuedFor("sync.github", githubB?.id ?? "")).toBe(1);
    expect(await queuedFor("sync.aws", pendingA?.id ?? "")).toBe(0);
    const [job] = await boss.findJobs("sync.aws", { key: awsA?.id ?? "" });
    expect(job?.data).toEqual({ orgId: awsA?.orgId, integrationId: awsA?.id });
  });

  it("doesn't double up when a sync from the last sweep is still queued", async () => {
    const before = await runSweep(boss);
    expect(before.enqueued).toBe(0);
    expect(before.targets).toBe(2);
  });
});

describe("daily chain heads", () => {
  it("publishes for the UTC day before", () => {
    expect(previousUtcDate(new Date("2026-12-17T00:05:00Z"))).toBe("2026-12-16");
    expect(previousUtcDate(new Date("2027-01-01T00:05:00Z"))).toBe("2026-12-31");
    expect(previousUtcDate(new Date("2028-03-01T23:59:00+05:30"))).toBe("2028-02-29");
  });

  it("enqueues one publish job per org, and a re-run adds none", async () => {
    const now = new Date("2026-12-17T00:05:00Z");
    const first = await fanOutChainHeads(boss, now);
    expect(first.date).toBe("2026-12-16");
    const queued = await boss.findJobs("ledger.publish-head", { data: { date: "2026-12-16" }, queued: true });
    expect(queued).toHaveLength(first.orgs);
    await fanOutChainHeads(boss, now);
    expect(await boss.findJobs("ledger.publish-head", { data: { date: "2026-12-16" }, queued: true })).toHaveLength(first.orgs);
  });
});

describe("worker", () => {
  it("boots on a fresh database, schedules the sweep at minute 7 and stops cleanly", async () => {
    const fresh = await startTestDatabase();
    try {
      const worker = await startWorker(fresh.appUrl, {
        storage: createMemoryStorage(),
        sts: { assumeRole: () => Promise.reject(new Error("unused")), callerAccount: () => Promise.reject(new Error("unused")) },
        snapshotAws: () => Promise.reject(new Error("unused")),
        github: null,
        keys: null,
        google: null,
        models: null,
        alerts: { keys: null, fetch, appUrl: null },
      });
      const probe = createBoss(fresh.appUrl, "client");
      await probe.start();
      expect(await probe.getSchedules("sweep.hourly")).toEqual([expect.objectContaining({ cron: SWEEP_CRON, timezone: "UTC" })]);
      expect(await probe.getSchedules("ledger.daily")).toEqual([expect.objectContaining({ cron: LEDGER_DAILY_CRON, timezone: "UTC" })]);
      expect(await probe.getSchedules("digest.sweep")).toEqual([expect.objectContaining({ cron: DIGEST_CRON, timezone: "UTC" })]);
      await probe.stop({ graceful: false });
      await worker.stop();
    } finally {
      await fresh.stop();
    }
  });
});
