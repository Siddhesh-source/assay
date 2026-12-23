import { PgBoss, type QueuePolicy } from "pg-boss";
import { z } from "zod";

// The queue catalogue (docs/tdd.md "Jobs, scheduling and retries"; decision 0006).
// Payloads carry ids only and are validated on send and on receive.

const orgId = z.uuid();
const Sync = z.strictObject({ orgId, integrationId: z.uuid() });

type QueueDef<S extends z.ZodType> = {
  payload: S;
  policy: QueuePolicy;
  retryLimit: number;
  /** Per-worker concurrency (the TDD's Concurrency column). */
  concurrency: number;
  /** Singleton key: at most one queued and one running job per key ("stately"). */
  key?: (payload: z.infer<S>) => string;
};
const queue = <S extends z.ZodType>(def: QueueDef<S>) => def;

export const QUEUES = {
  "sweep.hourly": queue({ payload: z.strictObject({}), policy: "exclusive", retryLimit: 2, concurrency: 1 }),
  "sync.aws": queue({ payload: Sync, policy: "stately", retryLimit: 5, concurrency: 4, key: (p) => p.integrationId }),
  "sync.github": queue({ payload: Sync, policy: "stately", retryLimit: 5, concurrency: 4, key: (p) => p.integrationId }),
  "sync.google": queue({ payload: Sync, policy: "stately", retryLimit: 5, concurrency: 4, key: (p) => p.integrationId }),
  "test.run": queue({
    payload: z.strictObject({ orgId, integrationId: z.uuid(), snapshotId: z.uuid() }),
    policy: "stately",
    retryLimit: 3,
    concurrency: 8,
    key: (p) => p.integrationId,
  }),
  "agent.explain": queue({
    payload: z.strictObject({ orgId, findingId: z.uuid() }),
    policy: "stately",
    retryLimit: 2,
    concurrency: 2,
    key: (p) => p.findingId,
  }),
  "agent.remediate": queue({
    payload: z.strictObject({ orgId, findingId: z.uuid(), requestedBy: z.uuid() }),
    policy: "stately",
    retryLimit: 1,
    concurrency: 2,
    key: (p) => p.findingId,
  }),
  /** A person approved a drafted fix: the worker, which holds the GitHub App key, opens the PR. */
  "remediation.open-pr": queue({
    payload: z.strictObject({ orgId, remediationId: z.uuid() }),
    policy: "stately",
    retryLimit: 2,
    concurrency: 2,
    key: (p) => p.remediationId,
  }),
  "agent.policy": queue({
    payload: z.strictObject({ orgId, documentId: z.uuid() }),
    policy: "stately",
    retryLimit: 1,
    concurrency: 1,
    key: (p) => p.documentId,
  }),
  "agent.questionnaire": queue({
    payload: z.strictObject({ orgId, documentId: z.uuid() }),
    policy: "stately",
    retryLimit: 1,
    concurrency: 1,
    key: (p) => p.documentId,
  }),
  "notify.drift": queue({ payload: z.strictObject({ orgId, findingIds: z.array(z.uuid()).min(1) }), policy: "standard", retryLimit: 5, concurrency: 4 }),
  "notify.digest": queue({ payload: z.strictObject({ orgId, findingIds: z.array(z.uuid()) }), policy: "standard", retryLimit: 5, concurrency: 4 }),
  /** Everything else Slack hears about; `ref` is the chain head's date or the report request's id. */
  "notify.event": queue({
    payload: z.discriminatedUnion("kind", [
      z.strictObject({ orgId, kind: z.literal("connected") }),
      z.strictObject({ orgId, kind: z.literal("chain-head"), ref: z.iso.date() }),
      z.strictObject({ orgId, kind: z.literal("report-request"), ref: z.uuid() }),
    ]),
    policy: "stately",
    retryLimit: 5,
    concurrency: 2,
    key: (p) => `${p.orgId}:${p.kind}:${"ref" in p ? p.ref : ""}`,
  }),
  /** Every 15 minutes: one notify.digest per org whose local time has just reached Monday 09:00. */
  "digest.sweep": queue({ payload: z.strictObject({}), policy: "exclusive", retryLimit: 2, concurrency: 1 }),
  /** Daily fan-out at 00:05 UTC: one ledger.publish-head per org for the day before. */
  "ledger.daily": queue({ payload: z.strictObject({}), policy: "exclusive", retryLimit: 2, concurrency: 1 }),
  "ledger.publish-head": queue({
    payload: z.strictObject({ orgId, date: z.iso.date() }),
    policy: "stately",
    retryLimit: 5,
    concurrency: 1,
    key: (p) => `${p.orgId}:${p.date}`,
  }),
};

export type QueueName = keyof typeof QUEUES;
export type Payload<N extends QueueName> = z.infer<(typeof QUEUES)[N]["payload"]>;
export const QUEUE_NAMES = Object.keys(QUEUES) as QueueName[];

/** Where a job goes after its last retry fails; the /ops page reads these. */
export const deadLetterOf = (name: QueueName) => `${name}.dead`;

const RETRY = { retryDelay: 30, retryBackoff: true, retryDelayMax: 3600 } as const;

/**
 * pg-boss on the `pgboss` schema as app_user. Only the worker installs, schedules and supervises;
 * the web app sends and reads.
 */
export function createBoss(connectionString: string, role: "worker" | "client"): PgBoss {
  const owner = role === "worker";
  return new PgBoss({
    connectionString,
    schema: "pgboss",
    createSchema: false,
    migrate: owner,
    schedule: owner,
    supervise: owner,
  });
}

/** Creates every queue and its dead-letter queue, and brings existing ones up to this config. */
export async function ensureQueues(boss: PgBoss): Promise<void> {
  for (const name of QUEUE_NAMES) {
    const { policy, retryLimit } = QUEUES[name];
    const deadLetter = deadLetterOf(name);
    await boss.createQueue(deadLetter, { retryLimit: 0 });
    await boss.createQueue(name, { policy, retryLimit, ...RETRY, deadLetter });
    await boss.updateQueue(name, { retryLimit, ...RETRY, deadLetter });
  }
}

/** Validates the payload, then sends it with the queue's singleton key. Null when the key is taken. */
export async function sendJob<N extends QueueName>(boss: PgBoss, name: N, payload: Payload<N>): Promise<string | null> {
  const data = parseJob(name, payload);
  const key = QUEUES[name].key as ((p: Payload<N>) => string) | undefined;
  return boss.send(name, data, key ? { singletonKey: key(data) } : {});
}

/** Validates a received payload; a malformed job fails instead of running. */
export function parseJob<N extends QueueName>(name: N, data: unknown): Payload<N> {
  // TypeScript can't tie a generic N to its own entry in the union; the schema is that entry's.
  const schema: z.ZodType = QUEUES[name].payload;
  return schema.parse(data) as Payload<N>;
}
