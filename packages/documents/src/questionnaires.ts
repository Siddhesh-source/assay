import { AppError, can, writeAudit, type Role } from "@assay/auth";
import { ANSWERS, documents, newId, notifyEvent, questionnaireAnswers, withTenant, type Tx } from "@assay/db";
import { sendJob } from "@assay/db/queue";
import { and, asc, eq, inArray } from "drizzle-orm";
import type { PgBoss } from "pg-boss";
import { z } from "zod";
import { parseQuestions } from "./questions";

type Actor = { userId: string; role: Role };

export const NewQuestionnaire = z.object({
  title: z.string().trim().min(1).max(120),
  format: z.enum(["csv", "text"]),
  content: z.string().min(1).max(500_000),
});
export type NewQuestionnaire = z.infer<typeof NewQuestionnaire>;

/** Imports a buyer's questions and starts agent.questionnaire on them. */
export async function createQuestionnaire(args: { boss: PgBoss; orgId: string; actor: Actor; input: NewQuestionnaire }): Promise<{ id: string; questions: number }> {
  const { boss, orgId, actor, input } = args;
  if (!can(actor.role, "document:create")) throw new AppError("forbidden", "Your role can't start a questionnaire.");
  const questions = parseQuestions(input.content, input.format);
  const id = newId();
  await withTenant(orgId, async (tx) => {
    await tx.insert(documents).values({ id, orgId, kind: "questionnaire_answer", title: input.title, version: 1, body: "", status: "drafting", author: "agent", createdBy: actor.userId });
    await tx.insert(questionnaireAnswers).values(questions.map((question, i) => ({ id: newId(), orgId, documentId: id, position: i + 1, question })));
    await writeAudit(tx, { orgId, actorUserId: actor.userId, action: "questionnaire.created", targetType: "questionnaire", targetId: id, details: { questions: questions.length } });
    await notifyEvent(tx, { orgId, type: "questionnaire.updated", ids: [id] });
  });
  // After the commit, so the job never sees a questionnaire that rolled back.
  await sendJob(boss, "agent.questionnaire", { orgId, documentId: id });
  return { id, questions: questions.length };
}

const load = async (tx: Tx, documentId: string) => {
  const [doc] = z.uuid().safeParse(documentId).success
    ? await tx.select().from(documents).where(and(eq(documents.id, documentId), eq(documents.kind, "questionnaire_answer")))
    : [];
  if (!doc) throw new AppError("not_found", "That questionnaire doesn't exist.");
  return doc;
};

/** Picks a failed run up where it stopped: answered questions stay answered. */
export async function resumeQuestionnaire(args: { boss: PgBoss; orgId: string; actor: Actor; documentId: string }): Promise<{ resumed: boolean }> {
  const { boss, orgId, actor, documentId } = args;
  if (!can(actor.role, "document:create")) throw new AppError("forbidden", "Your role can't start a questionnaire.");
  const resumed = await withTenant(orgId, async (tx) => {
    await load(tx, documentId);
    const rows = await tx.update(documents).set({ status: "drafting", error: null }).where(and(eq(documents.id, documentId), eq(documents.status, "failed"))).returning({ id: documents.id });
    if (rows.length) await notifyEvent(tx, { orgId, type: "questionnaire.updated", ids: [documentId] });
    return rows.length > 0;
  });
  if (resumed) await sendJob(boss, "agent.questionnaire", { orgId, documentId });
  return { resumed };
}

export const ReviewInput = z.object({ answer: z.enum(ANSWERS), body: z.string().trim().min(1, "Write the answer first.").max(2000) });
export type ReviewInput = z.infer<typeof ReviewInput>;

/**
 * A person's word on one answer: the agent's text accepted as it is, or their own. Changed text is
 * theirs, so it drops the agent's citations: those backed different words.
 */
export async function reviewAnswer(args: { orgId: string; actor: Actor; documentId: string; answerId: string; input: ReviewInput }): Promise<{ status: "approved"; edited: boolean }> {
  const { orgId, actor, documentId, answerId, input } = args;
  if (!can(actor.role, "document:approve")) throw new AppError("forbidden", "Your role can't approve answers.");
  return withTenant(orgId, async (tx) => {
    await load(tx, documentId);
    const [row] = z.uuid().safeParse(answerId).success
      ? await tx.select().from(questionnaireAnswers).where(and(eq(questionnaireAnswers.id, answerId), eq(questionnaireAnswers.documentId, documentId))).for("update")
      : [];
    if (!row) throw new AppError("not_found", "That question isn't in this questionnaire.");
    if (row.status === "pending") throw new AppError("questionnaire_not_ready", "The agent hasn't reached this question yet.");
    const edited = row.answer !== input.answer || row.body !== input.body;
    await tx
      .update(questionnaireAnswers)
      .set({ status: "approved", answer: input.answer, body: input.body, reviewReason: null, reviewedBy: actor.userId, reviewedAt: new Date(), ...(edited ? { author: "human" as const, citations: [], confidence: null } : {}) })
      .where(eq(questionnaireAnswers.id, row.id));
    await writeAudit(tx, { orgId, actorUserId: actor.userId, action: "questionnaire.answer_reviewed", targetType: "questionnaire", targetId: documentId, details: { question: row.position, answer: input.answer, edited } });
    await notifyEvent(tx, { orgId, type: "questionnaire.updated", ids: [documentId] });
    return { status: "approved" as const, edited };
  });
}

/**
 * The finished answers, for the export. Refused while any question still needs a person, so an
 * uncited or unsure answer can't leave the building (docs/scope.md "No hallucinated compliance").
 */
export async function exportQuestionnaire(args: { orgId: string; actor: Actor; documentId: string }) {
  const { orgId, actor, documentId } = args;
  if (!can(actor.role, "document:read") || actor.role === "auditor") throw new AppError("forbidden", "Your role can't export questionnaires.");
  return withTenant(orgId, async (tx) => {
    const doc = await load(tx, documentId);
    const open = await tx.$count(questionnaireAnswers, and(eq(questionnaireAnswers.documentId, documentId), inArray(questionnaireAnswers.status, ["pending", "needs_review"])));
    if (open > 0) throw new AppError("questionnaire_not_ready", `${open} ${open === 1 ? "answer still needs" : "answers still need"} a person. Review ${open === 1 ? "it" : "them"}, then export.`);
    const answers = await tx.select().from(questionnaireAnswers).where(eq(questionnaireAnswers.documentId, documentId)).orderBy(asc(questionnaireAnswers.position));
    await writeAudit(tx, { orgId, actorUserId: actor.userId, action: "questionnaire.exported", targetType: "questionnaire", targetId: documentId, details: { answers: answers.length } });
    return { title: doc.title, answers };
  });
}
