import { auditLog, closeTenantPool, documents, newId, orgs, questionnaireAnswers, users, withTenant } from "@assay/db";
import { createBoss, ensureQueues } from "@assay/db/queue";
import { startTestDatabase, type TestDatabase } from "@assay/db/testing";
import { eq } from "drizzle-orm";
import type { PgBoss } from "pg-boss";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createQuestionnaire, exportQuestionnaire, resumeQuestionnaire, reviewAnswer } from "./questionnaires";

let testDb: TestDatabase;
let boss: PgBoss;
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

async function seed() {
  const orgId = newId();
  const userId = newId();
  await testDb.db.insert(orgs).values({ id: orgId, name: "Acme", slug: `acme-${orgId.slice(-12)}` });
  await testDb.db.insert(users).values({ id: userId, email: `${userId}@example.com`, name: "Neha" });
  const actor = { userId, role: "owner" as const };
  const { id } = await createQuestionnaire({ boss, orgId, actor, input: { title: "Globex", format: "text", content: "MFA?\nBackups?" } });
  const rows = await withTenant(orgId, (tx) => tx.select().from(questionnaireAnswers).orderBy(questionnaireAnswers.position));
  const ids = rows.map((r) => r.id) as [string, string];
  return { orgId, actor, id, ids };
}
const citation = { id: "T1", summary: "MFA check passed.", source: { kind: "test", testId: "GW-01", status: "pass", evidenceId: null, seq: "1" } };

/** What the worker leaves: one ready answer, one for a person. */
const answered = (orgId: string, ids: [string, string], documentId: string) =>
  withTenant(orgId, async (tx) => {
    await tx.update(questionnaireAnswers).set({ status: "ready", answer: "yes", body: "MFA is on.", citations: [citation], confidence: 0.9 }).where(eq(questionnaireAnswers.id, ids[0]));
    await tx.update(questionnaireAnswers).set({ status: "needs_review", answer: "yes", body: "Daily, we think.", citations: [citation], confidence: 0.4, reviewReason: "low" }).where(eq(questionnaireAnswers.id, ids[1]));
    await tx.update(documents).set({ status: "draft" }).where(eq(documents.id, documentId));
  });

describe("questionnaires", () => {
  it("imports, blocks the export until a person settles each open answer, then exports", async () => {
    const { orgId, actor, id, ids } = await seed();
    expect(await boss.findJobs("agent.questionnaire", { data: { orgId, documentId: id } })).toHaveLength(1);
    await expect(reviewAnswer({ orgId, actor, documentId: id, answerId: ids[0], input: { answer: "yes", body: "x" } })).rejects.toMatchObject({ code: "questionnaire_not_ready" });
    await expect(exportQuestionnaire({ orgId, actor, documentId: id })).rejects.toMatchObject({ message: "2 answers still need a person. Review them, then export." });

    await answered(orgId, ids, id);
    await expect(exportQuestionnaire({ orgId, actor, documentId: id })).rejects.toMatchObject({ code: "questionnaire_not_ready", message: "1 answer still needs a person. Review it, then export." });

    // Accepting the agent's words keeps its sources; changing them makes the answer the person's own.
    expect(await reviewAnswer({ orgId, actor, documentId: id, answerId: ids[0], input: { answer: "yes", body: "MFA is on." } })).toEqual({ status: "approved", edited: false });
    expect(await reviewAnswer({ orgId, actor, documentId: id, answerId: ids[1], input: { answer: "yes", body: "Every night." } })).toEqual({ status: "approved", edited: true });
    const { answers } = await exportQuestionnaire({ orgId, actor, documentId: id });
    expect(answers).toMatchObject([
      { body: "MFA is on.", author: "agent", citations: [citation], reviewedBy: actor.userId },
      { body: "Every night.", author: "human", citations: [], confidence: null, reviewReason: null },
    ]);
    const actions = await withTenant(orgId, (tx) => tx.select({ action: auditLog.action }).from(auditLog));
    expect(actions.map((a) => a.action).sort()).toEqual(["questionnaire.answer_reviewed", "questionnaire.answer_reviewed", "questionnaire.created", "questionnaire.exported"]);
  });

  it("the database itself refuses a ready answer that is uncited or unsure", async () => {
    const { orgId, ids } = await seed();
    const set = (over: object) => withTenant(orgId, (tx) => tx.update(questionnaireAnswers).set({ status: "ready", answer: "yes", body: "x", citations: [citation], confidence: 0.7, ...over }).where(eq(questionnaireAnswers.id, ids[0])));
    for (const bad of [{ citations: [] }, { confidence: 0.69 }, { confidence: null }, { answer: "unknown" as const }]) await expect(set(bad), JSON.stringify(bad)).rejects.toMatchObject({ cause: { code: "23514" } });
    await set({}); // exactly at the bar
  });

  it("resumes only a failed run", async () => {
    const { orgId, actor, id } = await seed();
    expect(await resumeQuestionnaire({ boss, orgId, actor, documentId: id })).toEqual({ resumed: false });
    await withTenant(orgId, (tx) => tx.update(documents).set({ status: "failed", error: "x" }).where(eq(documents.id, id)));
    expect(await resumeQuestionnaire({ boss, orgId, actor, documentId: id })).toEqual({ resumed: true });
    expect((await withTenant(orgId, (tx) => tx.select().from(documents)))[0]).toMatchObject({ status: "drafting", error: null });
  });

  it("keeps roles, orgs and questionnaires apart", async () => {
    const a = await seed();
    const b = await seed();
    const input = { answer: "yes" as const, body: "x" };
    for (const role of ["engineer", "auditor"] as const) {
      const actor = { ...a.actor, role };
      await expect(createQuestionnaire({ boss, orgId: a.orgId, actor, input: { title: "t", format: "text", content: "q?" } })).rejects.toMatchObject({ code: "forbidden" });
      await expect(reviewAnswer({ orgId: a.orgId, actor, documentId: a.id, answerId: a.ids[0], input })).rejects.toMatchObject({ code: "forbidden" });
    }
    await expect(exportQuestionnaire({ orgId: a.orgId, actor: { ...a.actor, role: "auditor" }, documentId: a.id })).rejects.toMatchObject({ code: "forbidden" });
    await expect(exportQuestionnaire({ orgId: a.orgId, actor: a.actor, documentId: b.id })).rejects.toMatchObject({ code: "not_found" });
    await expect(reviewAnswer({ orgId: a.orgId, actor: a.actor, documentId: a.id, answerId: b.ids[0], input })).rejects.toMatchObject({ code: "not_found" });
    await expect(exportQuestionnaire({ orgId: a.orgId, actor: a.actor, documentId: "nope" })).rejects.toMatchObject({ code: "not_found" });
  });
});
