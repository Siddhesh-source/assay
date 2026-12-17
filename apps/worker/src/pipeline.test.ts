import { AwsSnapshot, type AwsSts } from "@assay/connectors";
import type { ControlTest } from "@assay/controls";
import noncompliantJson from "@assay/controls/fixtures/noncompliant.json";
import { closeTenantPool, evidence, findings, integrations, newId, orgs, testRuns, withTenant } from "@assay/db";
import { createBoss, ensureQueues } from "@assay/db/queue";
import { startTestDatabase, type TestDatabase } from "@assay/db/testing";
import { createMemoryStorage, verifyChain } from "@assay/ledger";
import { eq } from "drizzle-orm";
import type { PgBoss } from "pg-boss";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { snapshotKey, syncAws } from "./aws-sync";
import { runTests } from "./test-run";

let testDb: TestDatabase;
let boss: PgBoss;
const storage = createMemoryStorage();
const ACCOUNT = "123456789012";
const EXTERNAL_ID = "e".repeat(64);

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

/** STS that, like AWS, refuses the wrong external ID. */
const sts: AwsSts = {
  assumeRole: async (input) => {
    if (input.externalId !== EXTERNAL_ID || input.durationSeconds !== 900) throw Object.assign(new Error("AccessDenied"), { name: "AccessDenied" });
    return { accessKeyId: "AKIA-TEST", secretAccessKey: "test", sessionToken: "test" };
  },
  callerAccount: async () => ACCOUNT,
};

async function seed(status: "active" | "pending" = "active") {
  const orgId = newId();
  const integrationId = newId();
  await testDb.db.insert(orgs).values({ id: orgId, name: "Org", slug: `org-${orgId.slice(-12)}` });
  await withTenant(orgId, (tx) =>
    tx.insert(integrations).values({
      id: integrationId,
      orgId,
      kind: "aws",
      externalRef: ACCOUNT,
      status,
      config: { roleArn: `arn:aws:iam::${ACCOUNT}:role/AssayReadOnly`, externalId: EXTERNAL_ID },
    }),
  );
  return { orgId, integrationId };
}

/** One sync then one run, as the queue would chain them. */
async function syncAndRun(job: { orgId: string; integrationId: string }, snapshot: AwsSnapshot, tests?: ControlTest<AwsSnapshot>[]) {
  const synced = await syncAws({ boss, storage, sts, snapshotAws: async () => snapshot }, job);
  if ("skipped" in synced) throw new Error(`sync skipped: ${synced.skipped}`);
  const queued = await boss.findJobs("test.run", { key: job.integrationId, queued: true });
  expect(queued.map((j) => j.data)).toContainEqual({ ...job, snapshotId: synced.snapshotId });
  await boss.deleteJob("test.run", queued.map((j) => j.id));
  return runTests({ boss, storage, tests: tests ? { aws: tests } : undefined }, { ...job, snapshotId: synced.snapshotId });
}

const noncompliant = AwsSnapshot.parse(noncompliantJson);
const rows = (orgId: string) =>
  withTenant(orgId, async (tx) => ({
    runs: await tx.select().from(testRuns),
    evidence: await tx.select().from(evidence),
    findings: await tx.select().from(findings),
  }));

describe("sync.aws then test.run", () => {
  it("records 8 runs, 8 evidence records that verify, and a finding per failing resource", async () => {
    const job = await seed();
    const result = await syncAndRun(job, noncompliant);

    const { runs, evidence: records, findings: open } = await rows(job.orgId);
    expect(runs).toHaveLength(8);
    expect(runs.every((r) => r.status === "fail" && r.integrationId === job.integrationId)).toBe(true);
    expect(records.map((r) => r.seq).sort()).toEqual([1n, 2n, 3n, 4n, 5n, 6n, 7n, 8n]);
    expect(await verifyChain(job.orgId, { storage })).toMatchObject({ ok: true, head: { seq: 8n } });
    expect(open.map((f) => `${f.testId} ${f.resourceRef}`).sort()).toEqual([
      `AWS-01 arn:aws:iam::${ACCOUNT}:root`,
      `AWS-02 arn:aws:iam::${ACCOUNT}:user/bob`,
      `AWS-03 arn:aws:iam::${ACCOUNT}:user/bob`,
      `AWS-03 arn:aws:iam::${ACCOUNT}:user/legacy`,
      `AWS-04 arn:aws:rds:us-east-1:${ACCOUNT}:db:legacy`,
      "AWS-05 arn:aws:s3:::acme-public",
      `AWS-06 arn:aws:cloudtrail::${ACCOUNT}:account`,
      `AWS-07 arn:aws:guardduty:eu-west-1:${ACCOUNT}:account`,
      `AWS-07 arn:aws:guardduty:us-east-1:${ACCOUNT}:account`,
      `AWS-08 arn:aws:rds:us-east-1:${ACCOUNT}:db:legacy`,
    ]);
    expect(result).toMatchObject({ opened: 10, changed: 10 });

    // New findings get explained; the changes go out as one drift notification.
    const explain = await boss.findJobs<{ findingId: string }>("agent.explain", { data: { orgId: job.orgId } });
    expect(explain.map((j) => j.data.findingId).sort()).toEqual(open.map((f) => f.id).sort());
    const [drift] = await boss.findJobs<{ findingIds: string[] }>("notify.drift", { data: { orgId: job.orgId } });
    expect([...(drift?.data.findingIds ?? [])].sort()).toEqual(open.map((f) => f.id).sort());

    // The snapshot and integration show the sync; the snapshot holds no credential values.
    const [integration] = await withTenant(job.orgId, (tx) => tx.select().from(integrations));
    expect(integration?.lastSyncedAt).toBeInstanceOf(Date);
    const stored = [...storage.objects.keys()].filter((k) => k.startsWith(`org/${job.orgId}/snapshots/`));
    expect(stored).toHaveLength(1);
    expect(Buffer.from(storage.objects.get(stored[0] ?? "") ?? []).toString()).not.toContain("AKIA-TEST");
  });

  it("resolves a finding once the next run passes, and reopens it if it regresses", async () => {
    const job = await seed();
    await syncAndRun(job, noncompliant);
    const fixed = structuredClone(noncompliant);
    fixed.iam.root = { mfaActive: true, activeAccessKeys: 0 };
    const second = await syncAndRun(job, fixed);
    expect(second).toMatchObject({ opened: 0, changed: 1 });

    const root = async () => (await rows(job.orgId)).findings.find((f) => f.testId === "AWS-01");
    const resolved = await root();
    expect(resolved?.status).toBe("resolved");
    const fixingRun = (await rows(job.orgId)).runs.find((r) => r.id === resolved?.resolvedByRun);
    expect(fixingRun).toMatchObject({ testId: "AWS-01", status: "pass" });

    expect(await syncAndRun(job, noncompliant)).toMatchObject({ opened: 0, changed: 1 });
    expect(await root()).toMatchObject({ status: "open", resolvedByRun: null });
    expect((await rows(job.orgId)).findings).toHaveLength(10);
    expect(await verifyChain(job.orgId, { storage })).toMatchObject({ ok: true, head: { seq: 24n } });
  });

  it("records a test that throws as error and still runs the rest", async () => {
    const job = await seed();
    const broken: ControlTest<AwsSnapshot> = {
      id: "AWS-99",
      version: 1,
      title: "Broken",
      criteria: [],
      severity: "low",
      connector: "aws",
      fixable: false,
      run: () => {
        throw new Error("bad snapshot field");
      },
    };
    const { AWS_TESTS } = await import("@assay/controls");
    const result = await syncAndRun(job, noncompliant, [...AWS_TESTS, broken]);
    expect(result.statuses["AWS-99"]).toBe("error");
    const { runs, evidence: records } = await rows(job.orgId);
    expect(runs.find((r) => r.testId === "AWS-99")).toMatchObject({ status: "error", summary: { error: "bad snapshot field" } });
    expect(runs).toHaveLength(9);
    expect(records).toHaveLength(9);
  });

  it("skips an integration that isn't active, and fails on the wrong external ID", async () => {
    const pending = await seed("pending");
    expect(await syncAws({ boss, storage, sts, snapshotAws: async () => noncompliant }, pending)).toEqual({ skipped: "status pending" });

    const job = await seed();
    await withTenant(job.orgId, (tx) =>
      tx.update(integrations).set({ config: { roleArn: `arn:aws:iam::${ACCOUNT}:role/AssayReadOnly`, externalId: "f".repeat(64) } }).where(eq(integrations.id, job.integrationId)),
    );
    await expect(syncAws({ boss, storage, sts, snapshotAws: async () => noncompliant }, job)).rejects.toThrow("AccessDenied");
    expect([...storage.objects.keys()].some((k) => k.startsWith(`org/${job.orgId}/`))).toBe(false);
  });

  it("refuses a run whose snapshot isn't in storage", async () => {
    const job = await seed();
    const snapshotId = newId();
    await expect(runTests({ boss, storage }, { ...job, snapshotId })).rejects.toThrow(`Snapshot ${snapshotId} is missing`);
    expect(storage.objects.has(snapshotKey(job.orgId, snapshotId))).toBe(false);
  });
});
