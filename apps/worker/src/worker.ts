import { closeTenantPool } from "@assay/db";
import { createBoss, ensureQueues, parseJob, QUEUES } from "@assay/db/queue";
import { log } from "./log";
import { runSweep } from "./sweep";

/** Minute 7 of every hour, to stay off the :00 spike. pg-boss makes the cron single-leader. */
export const SWEEP_CRON = "7 * * * *";

export type Worker = { stop: () => Promise<void> };

/**
 * Starts pg-boss as the queue owner, ensures every queue, schedules the sweep and registers the
 * consumers that exist so far. sync.* and test.run consumers arrive with T7.
 */
export async function startWorker(databaseUrl: string): Promise<Worker> {
  const boss = createBoss(databaseUrl, "worker");
  boss.on("error", (error) => log("error", "pg-boss error", { error: error.message }));
  await boss.start();
  await ensureQueues(boss);
  await boss.schedule("sweep.hourly", SWEEP_CRON, {}, { tz: "UTC" });

  await boss.work("sweep.hourly", { localConcurrency: QUEUES["sweep.hourly"].concurrency }, async ([job]) => {
    parseJob("sweep.hourly", job?.data);
    const result = await runSweep(boss);
    log("info", "sweep enqueued syncs", result);
    return result;
  });

  log("info", "worker started", { sweep: SWEEP_CRON });
  return {
    stop: async () => {
      await boss.stop({ graceful: true, timeout: 30_000 });
      await closeTenantPool();
      log("info", "worker stopped");
    },
  };
}
