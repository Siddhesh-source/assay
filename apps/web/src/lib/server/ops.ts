import { AppError } from "@assay/auth";
import { createBoss, deadLetterOf, parseJob, QUEUE_NAMES, sendJob, type QueueName } from "@assay/db/queue";
import type { PgBoss } from "pg-boss";
import { z } from "zod";
import { env } from "./env";

// /ops: Assay staff only (decision 0006). Cross-org by design, so it shows ids, never customer data.

const store = globalThis as { __assayQueueClient?: Promise<PgBoss> };

/** Sends and reads only; the worker owns installs, cron and maintenance. */
export function getQueueClient(): Promise<PgBoss> {
  store.__assayQueueClient ??= (async () => {
    const boss = createBoss(env().DATABASE_URL, "client");
    boss.on("error", (error) => console.error("pg-boss client error", error.message));
    await boss.start();
    return boss;
  })();
  return store.__assayQueueClient;
}

export function isStaff(email: string): boolean {
  return env().ASSAY_OPS_EMAILS.includes(email.toLowerCase());
}

export const queueInput = z.enum(QUEUE_NAMES as [QueueName, ...QueueName[]]);

export type QueueRow = { name: QueueName; queued: number; active: number; failed: number; dead: number };
export type DeadJob = {
  id: string;
  queue: QueueName;
  attempts: number;
  error: string;
  failedAt: string;
  payload: [string, string][];
};

const ErrorOutput = z.object({ message: z.string() });
const DEAD_LIMIT = 50;

export async function readOps(): Promise<{ queues: QueueRow[]; dead: DeadJob[] }> {
  const boss = await getQueueClient();
  const stats = new Map((await boss.getQueues()).map((q) => [q.name, q]));
  const queues: QueueRow[] = [];
  const dead: DeadJob[] = [];
  for (const name of QUEUE_NAMES) {
    const jobs = await boss.findJobs(deadLetterOf(name), { queued: true, limit: DEAD_LIMIT });
    const q = stats.get(name);
    queues.push({ name, queued: q?.queuedCount ?? 0, active: q?.activeCount ?? 0, failed: q?.failedCount ?? 0, dead: jobs.length });
    for (const job of jobs) {
      const error = ErrorOutput.safeParse(job.sourceOutput);
      dead.push({
        id: job.id,
        queue: name,
        attempts: (job.sourceRetryCount ?? 0) + 1,
        error: error.success ? error.data.message : "No error was recorded.",
        failedAt: job.createdOn.toISOString(),
        payload: Object.entries(job.data ?? {}).map(([k, v]) => [k, Array.isArray(v) ? v.join(", ") : String(v)]),
      });
    }
  }
  dead.sort((a, b) => b.failedAt.localeCompare(a.failedAt));
  return { queues, dead };
}

/**
 * Re-sends a dead-lettered job's payload to its queue (validated, with its singleton key) and removes
 * the dead-letter copy. If the key is already queued, that job will do the work: nothing is lost.
 */
export async function retryDeadJob(queue: QueueName, id: string): Promise<{ requeued: boolean }> {
  const boss = await getQueueClient();
  const [job] = await boss.findJobs(deadLetterOf(queue), { id, queued: true });
  if (!job) throw new AppError("not_found", "That job isn't in the dead-letter queue any more.");
  const sent = await sendJob(boss, queue, parseJob(queue, job.data));
  await boss.deleteJob(deadLetterOf(queue), id);
  return { requeued: sent !== null };
}
