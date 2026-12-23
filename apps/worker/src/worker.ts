import { failConnection } from "@assay/alerts";
import { closeTenantPool } from "@assay/db";
import { createBoss, ensureQueues, parseJob, QUEUES, sendJob } from "@assay/db/queue";
import { publishChainHead } from "@assay/ledger";
import { syncAws, type SyncDeps } from "./aws-sync";
import { syncGitHub, type GitHubSyncDeps } from "./github-sync";
import { syncGoogle, type GoogleSyncDeps } from "./google-sync";
import { explainFinding, type ExplainDeps } from "./explain";
import { fanOutChainHeads } from "./ledger";
import { notifyDigest, notifyDrift, notifyOther, sweepDigests, type NotifyDeps } from "./notify";
import { openPullRequest } from "./open-pr";
import { draftPolicy, failPolicy } from "./policy";
import { answerQuestionnaire, failQuestionnaire } from "./questionnaire";
import { giveUp, remediateFinding, type RemediateDeps } from "./remediate";
import { log } from "./log";
import { runSweep } from "./sweep";
import { runTests, type TestRunDeps } from "./test-run";

/** Minute 7 of every hour, to stay off the :00 spike. pg-boss makes the cron single-leader. */
export const SWEEP_CRON = "7 * * * *";
/** 00:05 UTC: yesterday's chain heads (TDD queue table). */
export const LEDGER_DAILY_CRON = "5 0 * * *";
/** Sunday and Monday UTC cover Monday 09:00 in every time zone. */
export const DIGEST_CRON = "*/15 * * * 0,1";

export type Worker = { stop: () => Promise<void> };
/** What the jobs reach outside Postgres; injected so tests run without AWS. */
export type WorkerDeps = Omit<SyncDeps, "boss"> & Omit<TestRunDeps, "boss"> & Omit<GitHubSyncDeps, "boss" | "storage" | "fetch"> & Omit<GoogleSyncDeps, "boss" | "storage" | "fetch"> & Omit<ExplainDeps, "storage" | "now"> & Pick<RemediateDeps, "terraform"> & NotifyDeps;

/**
 * Starts pg-boss as the queue owner, ensures every queue, schedules the sweep and registers the
 * consumers: the sweep, connector syncs, test runs, the agents, Slack alerts and the daily
 * chain heads.
 */
export async function startWorker(databaseUrl: string, deps: WorkerDeps): Promise<Worker> {
  const boss = createBoss(databaseUrl, "worker");
  boss.on("error", (error) => log("error", "pg-boss error", { error: error.message }));
  await boss.start();
  await ensureQueues(boss);
  await boss.schedule("sweep.hourly", SWEEP_CRON, {}, { tz: "UTC" });
  await boss.schedule("ledger.daily", LEDGER_DAILY_CRON, {}, { tz: "UTC" });
  await boss.schedule("digest.sweep", DIGEST_CRON, {}, { tz: "UTC" });

  await boss.work("sweep.hourly", { localConcurrency: QUEUES["sweep.hourly"].concurrency }, async ([job]) => {
    parseJob("sweep.hourly", job?.data);
    const result = await runSweep(boss);
    log("info", "sweep enqueued syncs", result);
    return result;
  });

  await boss.work("sync.aws", { localConcurrency: QUEUES["sync.aws"].concurrency }, async ([job]) => {
    const data = parseJob("sync.aws", job?.data);
    const result = await syncAws({ ...deps, boss }, data);
    log("info", "aws sync finished", { ...data, ...result });
    return result;
  });

  await boss.work("sync.github", { localConcurrency: QUEUES["sync.github"].concurrency }, async ([job]) => {
    const data = parseJob("sync.github", job?.data);
    const result = await syncGitHub({ ...deps, boss }, data);
    log("info", "github sync finished", { ...data, ...result });
    return result;
  });

  await boss.work("sync.google", { localConcurrency: QUEUES["sync.google"].concurrency }, async ([job]) => {
    const data = parseJob("sync.google", job?.data);
    const result = await syncGoogle({ ...deps, boss }, data);
    log("info", "google sync finished", { ...data, ...result });
    return result;
  });

  await boss.work("test.run", { localConcurrency: QUEUES["test.run"].concurrency }, async ([job]) => {
    const data = parseJob("test.run", job?.data);
    const result = await runTests({ ...deps, boss }, data);
    log("info", "tests recorded", { ...data, opened: result.opened, changed: result.changed });
    return result;
  });

  await boss.work("agent.explain", { localConcurrency: QUEUES["agent.explain"].concurrency }, async ([job]) => {
    const data = parseJob("agent.explain", job?.data);
    const result = await explainFinding(deps, data);
    log("info", "explain finished", { ...data, ...result });
    return result;
  });

  await boss.work("agent.remediate", { localConcurrency: QUEUES["agent.remediate"].concurrency }, async ([job]) => {
    const data = parseJob("agent.remediate", job?.data);
    try {
      const result = await remediateFinding(deps, data);
      log("info", "remediation drafted", { ...data, ...result });
      return result;
    } catch (error) {
      // The queue retries once (TDD); after that the engineer sees why instead of a request stuck drafting.
      if ((job?.retryCount ?? 0) >= QUEUES["agent.remediate"].retryLimit) await giveUp(data, error instanceof Error ? error.message : String(error));
      throw error;
    }
  });

  await boss.work("agent.policy", { localConcurrency: QUEUES["agent.policy"].concurrency }, async ([job]) => {
    const data = parseJob("agent.policy", job?.data);
    try {
      const result = await draftPolicy(deps, data);
      log("info", "policy draft finished", { ...data, ...result });
      return result;
    } catch (error) {
      // One retry (TDD); after that the owner sees why instead of a version stuck drafting.
      if ((job?.retryCount ?? 0) >= QUEUES["agent.policy"].retryLimit) await failPolicy(data, "The model couldn't be reached. Try drafting again in a few minutes.");
      throw error;
    }
  });

  await boss.work("agent.questionnaire", { localConcurrency: QUEUES["agent.questionnaire"].concurrency }, async ([job]) => {
    const data = parseJob("agent.questionnaire", job?.data);
    try {
      const result = await answerQuestionnaire({ ...deps, boss }, data);
      log("info", "questionnaire batch finished", { ...data, ...result });
      return result;
    } catch (error) {
      if ((job?.retryCount ?? 0) >= QUEUES["agent.questionnaire"].retryLimit) await failQuestionnaire(data, "The model couldn't be reached. Answers so far are saved; resume in a few minutes.");
      throw error;
    }
  });

  await boss.work("remediation.open-pr", { localConcurrency: QUEUES["remediation.open-pr"].concurrency }, async ([job]) => {
    const data = parseJob("remediation.open-pr", job?.data);
    const result = await openPullRequest(deps, data);
    log("info", "fix pull request", { ...data, ...result });
    return result;
  });

  await boss.work("ledger.daily", { localConcurrency: QUEUES["ledger.daily"].concurrency }, async ([job]) => {
    parseJob("ledger.daily", job?.data);
    const result = await fanOutChainHeads(boss, new Date());
    log("info", "chain head publishing enqueued", result);
    return result;
  });

  await boss.work("ledger.publish-head", { localConcurrency: QUEUES["ledger.publish-head"].concurrency }, async ([job]) => {
    const { orgId, date } = parseJob("ledger.publish-head", job?.data);
    const head = await publishChainHead(orgId, date);
    if (head) await sendJob(boss, "notify.event", { orgId, kind: "chain-head", ref: date });
    log("info", head ? "chain head published" : "no evidence yet; no chain head", { orgId, date, seq: head?.seq.toString() ?? null });
    return { published: head !== null };
  });

  await boss.work("notify.drift", { localConcurrency: QUEUES["notify.drift"].concurrency }, async ([job]) => {
    const data = parseJob("notify.drift", job?.data);
    const result = await notifyDrift(deps, data);
    log("info", "drift alert", { orgId: data.orgId, findings: data.findingIds.length, ...result });
    return result;
  });

  await boss.work("digest.sweep", { localConcurrency: QUEUES["digest.sweep"].concurrency }, async ([job]) => {
    parseJob("digest.sweep", job?.data);
    const result = await sweepDigests(boss, new Date());
    if (result.queued > 0) log("info", "digests enqueued", result);
    return result;
  });

  await boss.work("notify.digest", { localConcurrency: QUEUES["notify.digest"].concurrency }, async ([job]) => {
    const data = parseJob("notify.digest", job?.data);
    const result = await notifyDigest(deps, data);
    log("info", "weekly digest", { orgId: data.orgId, findings: data.findingIds.length, ...result });
    return result;
  });

  await boss.work("notify.event", { localConcurrency: QUEUES["notify.event"].concurrency }, async ([job]) => {
    const data = parseJob("notify.event", job?.data);
    try {
      const result = await notifyOther(deps, data);
      log("info", "slack message", { ...data, ...result });
      return result;
    } catch (error) {
      if (data.kind === "connected" && (job?.retryCount ?? 0) >= QUEUES["notify.event"].retryLimit) await failConnection(data.orgId);
      throw error;
    }
  });

  log("info", "worker started", { sweep: SWEEP_CRON, ledgerDaily: LEDGER_DAILY_CRON });
  return {
    stop: async () => {
      await boss.stop({ graceful: true, timeout: 30_000 });
      await closeTenantPool();
      log("info", "worker stopped");
    },
  };
}
