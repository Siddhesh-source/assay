import { createFakeProvider, type FakeReply } from "@assay/ai";
import { closeTenantPool, documents, integrations, newId, orgs, questionnaireAnswers, testRuns, withTenant } from "@assay/db";
import { createBoss, ensureQueues } from "@assay/db/queue";
import { startTestDatabase, type TestDatabase } from "@assay/db/testing";
import { appendEvidence, createMemoryStorage } from "@assay/ledger";
import { getQuestionnaire } from "@assay/views";
import { eq } from "drizzle-orm";
import type { PgBoss } from "pg-boss";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { answerQuestionnaire, failQuestionnaire } from "./questionnaire";

let testDb: TestDatabase;
let boss: PgBoss;
const storage = createMemoryStorage();
beforeAll(async () => {
  testDb = await startTestDatabase();
  process.env.DATABASE_URL = testDb.appUrl;
  boss = createBoss(testDb.appUrl, "worker");
  await boss.start();
  await ensureQueues(boss);
});
afterAll(async () => {
  await boss?.stop({ graceful: false });
  await closeTenantPool();
  await testDb?.stop();
});

/** An org with an approved and a newer unapproved policy, one check passing on one account and failing on another, and an earlier answer. */
async function seed(questions: string[]) {
  const orgId = newId();
  const documentId = newId();
  await testDb.db.insert(orgs).values({ id: orgId, name: "Acme", slug: `acme-${orgId.slice(-12)}` });
  await withTenant(orgId, async (tx) => {
    for (const [i, status] of (["fail", "pass"] as const).entries()) {
      const integrationId = newId();
      const runId = newId();
      const at = new Date(`2026-12-2${i}T09:00:00Z`);
      await tx.insert(integrations).values({ id: integrationId, orgId, kind: "aws", externalRef: newId(), status: "active" });
      await tx.insert(testRuns).values({ id: runId, orgId, integrationId, testId: "AWS-08", testVersion: 1, status, startedAt: at, finishedAt: at, summary: {} });
      await appendEvidence(tx, { orgId, testRunId: runId, recordedAt: at, payload: { results: [{ status, observed: { backupRetentionPeriod: 14 } }] } }, storage);
    }
    const policy = { orgId, kind: "policy" as const, policyKey: "access-control", title: "Access Control Policy", body: "" };
    await tx.insert(documents).values([
      { ...policy, id: newId(), version: 1, status: "approved", sections: [{ heading: "Authentication", body_md: "Everyone uses multi-factor authentication [E1, E2]." }] },
      { ...policy, id: newId(), version: 2, status: "draft", sections: [{ heading: "Authentication", body_md: "UNAPPROVED multi-factor text." }] },
    ]);
    const earlier = newId();
    await tx.insert(documents).values({ id: earlier, orgId, kind: "questionnaire_answer", title: "Globex", version: 1, body: "", status: "draft" });
    const old = { orgId, documentId: earlier, answer: "yes" as const };
    await tx.insert(questionnaireAnswers).values([
      { ...old, id: newId(), position: 1, question: "Where is data hosted?", status: "approved", body: "In Mumbai.", author: "human", reviewedAt: new Date() },
      { ...old, id: newId(), position: 2, question: "Is data hosted twice?", status: "needs_review", body: "UNREVIEWED hosted data." },
    ]);
    await tx.insert(documents).values({ id: documentId, orgId, kind: "questionnaire_answer", title: "Initech", version: 1, body: "", status: "drafting", author: "agent" });
    await tx.insert(questionnaireAnswers).values(questions.map((question, i) => ({ id: newId(), orgId, documentId, position: i + 1, question })));
  });
  return { orgId, documentId };
}
const a = (id: string, over: object = {}) => ({ id, answer: "yes", text: "Everyone uses multi-factor authentication.", citations: ["P1"], confidence: 0.95, ...over });
const reply = (...answers: object[]) => JSON.stringify({ answers });
const models = (replies: FakeReply[]) => {
  const provider = createFakeProvider(replies);
  return Object.assign(() => provider, { provider });
};

describe("agent.questionnaire", () => {
  it("answers from approved sources only; cited, sure answers are ready and the rest wait for a person", async () => {
    const job = await seed(["Is multi-factor on?", "Are backups on?", "Where is data hosted?", "Any breaches?"]);
    const m = models([
      (req) => {
        const user = req.messages[0]?.content ?? "";
        expect(user).toContain("Access Control Policy, Authentication: Everyone uses multi-factor authentication.");
        expect(user).toContain("In Mumbai.");
        expect(user).not.toMatch(/UNAPPROVED|UNREVIEWED|\[E1/);
        // The older failing account wins over the newer passing one.
        expect(user).toContain("failed on 1 of 1 resources");
        return reply(a("Q1"), a("Q2", { text: "Backups are on.", citations: ["T1"] }), a("Q3", { text: "In Mumbai.", citations: ["A1"], confidence: 0.5 }), a("Q4", { answer: "unknown", text: "No record.", citations: [] }));
      },
    ]);
    expect(await answerQuestionnaire({ boss, storage, models: m }, job)).toEqual({ answered: 4, remaining: 0 });
    const q = await getQuestionnaire(job.orgId, job.documentId);
    expect(q).toMatchObject({ status: "draft", total: 4, counts: { ready: 1, needs_review: 3, pending: 0, approved: 0 } });
    expect(q?.answers.map((x) => [x.status, x.reviewReason])).toEqual([
      ["ready", null],
      ["needs_review", "The answer is yes, but AWS-08 isn't passing."],
      ["needs_review", "The agent's confidence is 50%, under the 70% needed."],
      ["needs_review", "The sources don't settle this question."],
    ]);
    expect(q?.answers[0]?.citations).toMatchObject([{ id: "P1", source: { kind: "policy", version: 1 } }]);
    expect(await answerQuestionnaire({ boss, storage, models: models([]) }, job)).toEqual({ skipped: "not a questionnaire being drafted" });
  });

  it("leaves only the bad question to a person: a secret in one, no usable answer for another", async () => {
    const job = await seed(["Is multi-factor on?", "Is AKIAABCDEFGHIJKLMNOP your key?", "Backups?"]);
    const m = models([reply(a("Q1")), "not json", "still not json"]);
    expect(await answerQuestionnaire({ boss, storage, models: m }, job)).toEqual({ answered: 3, remaining: 0 });
    const q = await getQuestionnaire(job.orgId, job.documentId);
    expect(q?.answers.map((x) => x.status)).toEqual(["ready", "needs_review", "needs_review"]);
    expect(q?.answers[1]?.reviewReason).toContain("held a secret");
    expect(JSON.stringify(m.provider.requests)).not.toContain("AKIA");
  });

  it("keeps finished batches when the provider drops out, then finishes them on the retry", async () => {
    const job = await seed(Array.from({ length: 7 }, (_, i) => `Is multi-factor on for team ${i}?`));
    const five = ["Q1", "Q2", "Q3", "Q4", "Q5"].map((id) => a(id));
    await expect(answerQuestionnaire({ boss, storage, models: models([reply(...five)]) }, job)).rejects.toThrow("ran out");
    expect((await getQuestionnaire(job.orgId, job.documentId))?.counts).toMatchObject({ ready: 5, pending: 2 });
    await failQuestionnaire(job, "down");
    expect(await getQuestionnaire(job.orgId, job.documentId)).toMatchObject({ status: "failed", error: "down" });
    await withTenant(job.orgId, (tx) => tx.update(documents).set({ status: "drafting" }).where(eq(documents.id, job.documentId)));
    expect(await answerQuestionnaire({ boss, storage, models: models([reply(a("Q1"), a("Q2"))]) }, job)).toEqual({ answered: 2, remaining: 0 });
  });

  it("hands a long questionnaire to a follow-up job", async () => {
    const job = await seed(Array.from({ length: 32 }, () => "Is multi-factor on?"));
    const five = reply(...["Q1", "Q2", "Q3", "Q4", "Q5"].map((id) => a(id)));
    expect(await answerQuestionnaire({ boss, storage, models: models(Array<string>(6).fill(five)) }, job)).toEqual({ answered: 30, remaining: 2 });
    expect(await getQuestionnaire(job.orgId, job.documentId)).toMatchObject({ status: "drafting", counts: { pending: 2 } });
    expect(await boss.findJobs("agent.questionnaire", { data: job })).toHaveLength(1);
  });

  it("fails plainly without a model", async () => {
    const job = await seed(["MFA?"]);
    expect(await answerQuestionnaire({ boss, storage, models: null }, job)).toEqual({ failed: "no model configured" });
  });
});
