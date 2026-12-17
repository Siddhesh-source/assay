import { AwsSnapshot, GitHubSnapshot, GoogleSnapshot } from "@assay/connectors";
import { AWS_TESTS, GITHUB_TESTS, GOOGLE_TESTS, overallStatus, type ControlTest, type ResourceResult } from "@assay/controls";
import { findings, integrations, newId, notifyEvent, testRuns, withTenant, type Tx } from "@assay/db";
import { sendJob } from "@assay/db/queue";
import { appendEvidence, type ObjectStorage } from "@assay/ledger";
import { and, eq, inArray } from "drizzle-orm";
import type { PgBoss } from "pg-boss";
import type { z } from "zod";
import { snapshotKey } from "./sync";

/** Test suites by connector; tests may swap one in (for a test that throws, say). */
export type Suites = { aws: readonly ControlTest<AwsSnapshot>[]; github: readonly ControlTest<GitHubSnapshot>[]; google: readonly ControlTest<GoogleSnapshot>[] };

export type TestRunDeps = {
  boss: PgBoss;
  storage: ObjectStorage;
  tests?: Partial<Suites>;
  now?: () => Date;
};

type TestMeta = Pick<ControlTest<unknown>, "id" | "version" | "severity">;
type Outcome = { test: TestMeta; results: ResourceResult[]; error: string | null };

/** Parses the stored snapshot with its connector's schema and runs every test; one that throws is `error`. */
function runSuite<S extends { takenAt: string }>(schema: z.ZodType<S>, tests: readonly ControlTest<S>[], raw: unknown) {
  const snapshot = schema.parse(raw);
  const outcomes: Outcome[] = tests.map((test) => {
    try {
      return { test, results: test.run(snapshot), error: null };
    } catch (error) {
      return { test, results: [], error: error instanceof Error ? error.message : String(error) };
    }
  });
  return { takenAt: snapshot.takenAt, outcomes };
}

/**
 * Opens or refreshes a finding per failing resource and resolves those now passing. Findings are
 * keyed by (org, test, resource): resource refs carry the account, so accounts don't collide.
 */
async function reconcile(tx: Tx, orgId: string, runId: string, outcome: Outcome) {
  const opened: string[] = [];
  const changed: string[] = [];
  const failing = outcome.results.filter((r) => r.status === "fail");
  const healthy = outcome.results.filter((r) => r.status !== "fail").map((r) => r.resourceRef);

  for (const r of failing) {
    const [existing] = await tx
      .select()
      .from(findings)
      .where(and(eq(findings.testId, outcome.test.id), eq(findings.resourceRef, r.resourceRef)));
    if (!existing) {
      const id = newId();
      await tx.insert(findings).values({ id, orgId, testId: outcome.test.id, resourceRef: r.resourceRef, severity: outcome.test.severity, firstSeenRun: runId, lastSeenRun: runId });
      opened.push(id);
      changed.push(id);
    } else if (existing.status === "resolved") {
      await tx.update(findings).set({ status: "open", lastSeenRun: runId, resolvedByRun: null }).where(eq(findings.id, existing.id));
      changed.push(existing.id);
    } else {
      await tx.update(findings).set({ lastSeenRun: runId }).where(eq(findings.id, existing.id));
    }
  }

  if (healthy.length > 0) {
    const resolved = await tx
      .update(findings)
      .set({ status: "resolved", resolvedByRun: runId })
      .where(and(eq(findings.testId, outcome.test.id), inArray(findings.resourceRef, healthy), inArray(findings.status, ["open", "fix_proposed"])))
      .returning({ id: findings.id });
    changed.push(...resolved.map((f) => f.id));
  }
  return { opened, changed };
}

/**
 * test.run (TDD "Run pipeline"): run every test against the stored snapshot, then in one tenant
 * transaction write a test_runs row and an evidence record per test and reconcile findings. A
 * failure rolls all of it back, so a retry never leaves half a run.
 */
export async function runTests(deps: TestRunDeps, job: { orgId: string; integrationId: string; snapshotId: string }) {
  const [integration] = await withTenant(job.orgId, (tx) => tx.select({ kind: integrations.kind }).from(integrations).where(eq(integrations.id, job.integrationId)));
  if (!integration) throw new Error(`Integration ${job.integrationId} doesn't exist in this org.`);
  const bytes = await deps.storage.get(snapshotKey(job.orgId, job.snapshotId));
  if (!bytes) throw new Error(`Snapshot ${job.snapshotId} is missing from storage.`);
  const raw: unknown = JSON.parse(Buffer.from(bytes).toString("utf8"));

  const startedAt = deps.now?.() ?? new Date();
  const kind = integration.kind;
  const snapshot =
    kind === "aws"
      ? runSuite(AwsSnapshot, deps.tests?.aws ?? AWS_TESTS, raw)
      : kind === "github"
        ? runSuite(GitHubSnapshot, deps.tests?.github ?? GITHUB_TESTS, raw)
        : runSuite(GoogleSnapshot, deps.tests?.google ?? GOOGLE_TESTS, raw);
  const { outcomes } = snapshot;
  const finishedAt = deps.now?.() ?? new Date();

  const { opened, changed, statuses } = await withTenant(job.orgId, async (tx) => {
    const opened: string[] = [];
    const runIds: string[] = [];
    const changed: string[] = [];
    const statuses: Record<string, string> = {};
    for (const outcome of outcomes) {
      const status = outcome.error ? "error" : overallStatus(outcome.results);
      statuses[outcome.test.id] = status;
      const runId = newId();
      runIds.push(runId);
      const counts = Object.fromEntries(["pass", "fail", "not_applicable"].map((s) => [s, outcome.results.filter((r) => r.status === s).length]));
      await tx.insert(testRuns).values({
        id: runId,
        orgId: job.orgId,
        integrationId: job.integrationId,
        testId: outcome.test.id,
        testVersion: outcome.test.version,
        status,
        startedAt,
        finishedAt,
        summary: outcome.error ? { error: outcome.error } : counts,
      });
      // The payload is what an auditor needs to re-check the decision: each result's observed
      // fields are the slice of the snapshot it used.
      await appendEvidence(
        tx,
        {
          orgId: job.orgId,
          testRunId: runId,
          recordedAt: finishedAt,
          payload: { test: outcome.test.id, version: outcome.test.version, connector: kind, snapshotId: job.snapshotId, takenAt: snapshot.takenAt, status, error: outcome.error, results: outcome.results },
        },
        deps.storage,
      );
      if (outcome.error) continue; // An errored test tells us nothing about its findings.
      const r = await reconcile(tx, job.orgId, runId, outcome);
      opened.push(...r.opened);
      changed.push(...r.changed);
    }
    // Delivered when this transaction commits, so screens never refresh into half a run.
    await notifyEvent(tx, { orgId: job.orgId, type: "run.finished", ids: runIds });
    if (changed.length > 0) await notifyEvent(tx, { orgId: job.orgId, type: "finding.changed", ids: changed });
    return { opened, changed, statuses };
  });

  if (changed.length > 0) await sendJob(deps.boss, "notify.drift", { orgId: job.orgId, findingIds: changed });
  for (const findingId of opened) await sendJob(deps.boss, "agent.explain", { orgId: job.orgId, findingId });
  return { statuses, opened: opened.length, changed: changed.length };
}
