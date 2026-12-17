import type { PgBoss } from "pg-boss";
import { afterAll, beforeAll, describe, expect, it, inject } from "vitest";
import { newId } from "./ids";
import { createBoss, deadLetterOf, ensureQueues, parseJob, QUEUE_NAMES, QUEUES, sendJob } from "./queue";

let boss: PgBoss;

beforeAll(async () => {
  boss = createBoss(inject("appUrl"), "worker");
  boss.on("error", (error) => console.error(error));
  await boss.start();
  await ensureQueues(boss);
}, 60_000);
afterAll(async () => {
  await boss?.stop({ graceful: false });
});

describe("queue catalogue", () => {
  it("creates every queue with its dead-letter queue, as app_user in the pgboss schema", async () => {
    for (const name of QUEUE_NAMES) {
      const queue = await boss.getQueue(name);
      expect(queue, name).toMatchObject({ name, policy: QUEUES[name].policy, retryLimit: QUEUES[name].retryLimit, deadLetter: deadLetterOf(name) });
      expect(await boss.getQueue(deadLetterOf(name))).toMatchObject({ name: deadLetterOf(name) });
    }
    const { rows } = await boss.getDb().executeSql("select tableowner from pg_tables where schemaname = 'pgboss' and tablename = 'job'");
    expect(rows).toEqual([{ tableowner: "app_user" }]);
  });

  it("is idempotent", async () => {
    await expect(ensureQueues(boss)).resolves.toBeUndefined();
  });

  it("rejects a bad payload on send and on receive", async () => {
    // Type-correct but invalid: only the runtime check can catch a malformed id.
    await expect(sendJob(boss, "sync.aws", { orgId: newId(), integrationId: "nope" })).rejects.toThrow();
    // @ts-expect-error: unknown fields are refused, so nothing unvetted rides along in a job
    await expect(sendJob(boss, "sync.aws", { orgId: newId(), integrationId: newId(), token: "x" })).rejects.toThrow();
    expect(() => parseJob("test.run", { orgId: newId() })).toThrow();
    const ok = { orgId: newId(), integrationId: newId(), snapshotId: newId() };
    expect(parseJob("test.run", ok)).toEqual(ok);
  });

  it("keeps one queued job per singleton key", async () => {
    const payload = { orgId: newId(), integrationId: newId() };
    const first = await sendJob(boss, "sync.github", payload);
    const second = await sendJob(boss, "sync.github", payload);
    expect(first).toEqual(expect.any(String));
    expect(second).toBeNull();
    expect(await sendJob(boss, "sync.github", { ...payload, integrationId: newId() })).toEqual(expect.any(String));
  });

  it("moves a job to its dead-letter queue after its last retry", async () => {
    await boss.updateQueue("agent.remediate", { retryDelay: 0, retryBackoff: false });
    try {
      const payload = { orgId: newId(), findingId: newId(), requestedBy: newId() };
      const id = await sendJob(boss, "agent.remediate", payload);
      for (let attempt = 0; attempt <= QUEUES["agent.remediate"].retryLimit; attempt++) {
        const [job] = await boss.fetch("agent.remediate");
        expect(job?.id).toBe(id);
        await boss.fail("agent.remediate", job?.id ?? "", { message: `attempt ${attempt} failed` });
      }
      const [original] = await boss.findJobs("agent.remediate", { id: id ?? "" });
      expect(original?.state).toBe("failed");
      const dead = await boss.findJobs(deadLetterOf("agent.remediate"), { data: { findingId: payload.findingId } });
      expect(dead).toHaveLength(1);
      expect(dead[0]?.data).toEqual(payload);
    } finally {
      await ensureQueues(boss);
    }
  });
});
