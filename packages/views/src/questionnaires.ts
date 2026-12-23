import { AnswerCitation } from "@assay/ai/questionnaires";
import { documents, questionnaireAnswers, users, withTenant, type Answer, type AnswerStatus, type DocumentStatus } from "@assay/db";
import { and, asc, count, desc, eq } from "drizzle-orm";
import { z } from "zod";

type Counts = Record<AnswerStatus, number>;
export type QuestionnaireRow = { id: string; title: string; status: DocumentStatus; error: string | null; createdAt: string; total: number; counts: Counts };
export type AnswerRow = {
  id: string;
  position: number;
  question: string;
  status: AnswerStatus;
  answer: Answer | null;
  body: string;
  citations: AnswerCitation[];
  confidence: number | null;
  reviewReason: string | null;
  author: "agent" | "human";
  reviewedBy: string | null;
  reviewedAt: string | null;
};
export type QuestionnaireDetail = QuestionnaireRow & { answers: AnswerRow[] };

const tally = (rows: { status: AnswerStatus; n: number }[]): Counts => {
  const counts: Counts = { pending: 0, needs_review: 0, ready: 0, approved: 0 };
  for (const r of rows) counts[r.status] += r.n;
  return counts;
};
const row = (d: typeof documents.$inferSelect, counts: Counts): QuestionnaireRow => ({
  id: d.id,
  title: d.title,
  status: d.status,
  error: d.error,
  createdAt: d.createdAt.toISOString(),
  total: Object.values(counts).reduce((a, b) => a + b, 0),
  counts,
});

/** Every questionnaire, newest first, with how far along it is. */
export async function listQuestionnaires(orgId: string): Promise<QuestionnaireRow[]> {
  return withTenant(orgId, async (tx) => {
    const docs = await tx.select().from(documents).where(eq(documents.kind, "questionnaire_answer")).orderBy(desc(documents.createdAt), desc(documents.id));
    const counts = await tx.select({ documentId: questionnaireAnswers.documentId, status: questionnaireAnswers.status, n: count() }).from(questionnaireAnswers).groupBy(questionnaireAnswers.documentId, questionnaireAnswers.status);
    return docs.map((d) => row(d, tally(counts.filter((c) => c.documentId === d.id))));
  });
}

export async function getQuestionnaire(orgId: string, id: string): Promise<QuestionnaireDetail | null> {
  if (!z.uuid().safeParse(id).success) return null;
  return withTenant(orgId, async (tx) => {
    const [doc] = await tx.select().from(documents).where(and(eq(documents.id, id), eq(documents.kind, "questionnaire_answer")));
    if (!doc) return null;
    const rows = await tx
      .select({ a: questionnaireAnswers, reviewer: users.email })
      .from(questionnaireAnswers)
      .leftJoin(users, eq(users.id, questionnaireAnswers.reviewedBy))
      .where(eq(questionnaireAnswers.documentId, id))
      .orderBy(asc(questionnaireAnswers.position));
    return {
      ...row(doc, tally(rows.map((r) => ({ status: r.a.status, n: 1 })))),
      answers: rows.map(({ a, reviewer }) => ({
        id: a.id,
        position: a.position,
        question: a.question,
        status: a.status,
        answer: a.answer,
        body: a.body,
        citations: z.array(AnswerCitation).catch([]).parse(a.citations),
        confidence: a.confidence,
        reviewReason: a.reviewReason,
        author: a.author,
        reviewedBy: reviewer,
        reviewedAt: a.reviewedAt?.toISOString() ?? null,
      })),
    };
  });
}
