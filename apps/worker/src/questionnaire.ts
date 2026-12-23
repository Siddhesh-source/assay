import { AgentOutputError, dbRunLogger, generate, QUESTION_BATCH, questionnaireAgent, reviewReason, SecretInPromptError, selectSources, testSummary, type DraftAnswer, type ModelProvider, type Tier } from "@assay/ai";
import { PolicySection } from "@assay/ai/policies";
import type { AnswerCitation } from "@assay/ai/questionnaires";
import { documents, notifyEvent, orgs, questionnaireAnswers, withTenant } from "@assay/db";
import { sendJob } from "@assay/db/queue";
import type { ObjectStorage } from "@assay/ledger";
import { and, asc, desc, eq, ne, sql } from "drizzle-orm";
import type { PgBoss } from "pg-boss";
import { z } from "zod";
import { log } from "./log";
import { readPayload, TITLES } from "./policy";

export type QuestionnaireDeps = { boss: PgBoss; storage: ObjectStorage | null; models: ((tier: Tier) => ModelProvider) | null };
export type QuestionnaireResult = { answered: number; remaining: number } | { failed: string } | { skipped: string };
type Job = { orgId: string; documentId: string };

/** Batches one job runs before handing the rest to the next, so 300 questions never outlive a job's 15 minutes. */
const BATCHES_PER_JOB = 6;
const MAX_EARLIER_ANSWERS = 200;
const clip = (s: string) => s.replace(/\s+/g, " ").trim().slice(0, 1600);

type RunRow = { test_id: string; status: "pass" | "fail" | "error" | "not_applicable"; finished_at: Date | string; evidence_id: string | null; seq: string | null; payload_key: string | null };
const WORST = ["fail", "error", "pass", "not_applicable"] as const;

/** Everything an answer may rest on: approved policies, each check's latest result, earlier approved answers. */
async function loadSources(deps: QuestionnaireDeps, job: Job): Promise<AnswerCitation[]> {
  const { policies, runs, earlier } = await withTenant(job.orgId, async (tx) => ({
    policies: await tx
      .selectDistinctOn([documents.policyKey], { key: documents.policyKey, title: documents.title, version: documents.version, sections: documents.sections })
      .from(documents)
      .where(and(eq(documents.kind, "policy"), eq(documents.status, "approved")))
      .orderBy(documents.policyKey, desc(documents.version)),
    runs: (
      await tx.execute<RunRow>(sql`
        select distinct on (r.integration_id, r.test_id) r.test_id, r.status, r.finished_at, e.id as evidence_id, e.seq::text as seq, e.payload_key
        from test_runs r join integrations i on i.id = r.integration_id left join evidence e on e.test_run_id = r.id
        where i.status = 'active'
        order by r.integration_id, r.test_id, r.finished_at desc`)
    ).rows,
    earlier: await tx
      .select({ question: questionnaireAnswers.question, answer: questionnaireAnswers.answer, body: questionnaireAnswers.body, documentId: documents.id, title: documents.title })
      .from(questionnaireAnswers)
      .innerJoin(documents, eq(documents.id, questionnaireAnswers.documentId))
      .where(and(eq(questionnaireAnswers.status, "approved"), ne(questionnaireAnswers.answer, "unknown"), ne(questionnaireAnswers.documentId, job.documentId)))
      .orderBy(desc(questionnaireAnswers.reviewedAt))
      .limit(MAX_EARLIER_ANSWERS),
  }));

  // One result per check: its worst across integrations, so one healthy account never hides another's failure.
  const worst = new Map<string, RunRow>();
  for (const r of runs) {
    const seen = worst.get(r.test_id);
    if (!seen || WORST.indexOf(r.status) < WORST.indexOf(seen.status)) worst.set(r.test_id, r);
  }
  const tests = await Promise.all(
    [...worst.values()]
      .sort((a, b) => a.test_id.localeCompare(b.test_id))
      .map(async (r) => ({
        summary: testSummary({ testId: r.test_id, title: TITLES.get(r.test_id) ?? r.test_id, status: r.status, finishedAt: new Date(r.finished_at).toISOString(), evidenceId: r.evidence_id, seq: r.seq, ...(await readPayload(deps.storage, r.payload_key)) }),
        source: { kind: "test" as const, testId: r.test_id, status: r.status, evidenceId: r.evidence_id, seq: r.seq },
      })),
  );
  const sections = policies.flatMap((p) =>
    z
      .array(PolicySection)
      .catch([])
      .parse(p.sections)
      .map((s) => ({
        // A policy's own [E3] markers mean nothing here and would read as source ids.
        summary: clip(`${p.title}, ${s.heading}: ${s.body_md.replace(/\s*\[E\d+(?:\s*,\s*E\d+)*\]/g, "")}`),
        source: { kind: "policy" as const, policyKey: p.key ?? "", title: p.title, version: p.version, heading: s.heading },
      })),
  );
  const newest = [...new Map([...earlier].reverse().map((e) => [e.question.toLowerCase(), e])).values()];
  const answers = newest.map((e) => ({ summary: clip(`Question: "${e.question}" Approved answer (${e.answer}): ${e.body}`), source: { kind: "answer" as const, documentId: e.documentId, title: e.title } }));
  const number = (prefix: string, items: Omit<AnswerCitation, "id">[]) => items.map((item, i) => ({ id: `${prefix}${i + 1}`, ...item }));
  return [...number("P", sections), ...number("T", tests), ...number("A", answers)];
}

export async function failQuestionnaire(job: Job, reason: string): Promise<void> {
  await withTenant(job.orgId, async (tx) => {
    await tx.update(documents).set({ status: "failed", error: reason }).where(and(eq(documents.id, job.documentId), eq(documents.status, "drafting")));
    await notifyEvent(tx, { orgId: job.orgId, type: "questionnaire.updated", ids: [job.documentId] });
  });
}

type Question = { id: string; question: string };
type Outcome = { row: Question; answer: DraftAnswer | null; review: string | null; citations: AnswerCitation[] };

/** One batch through the agent. A batch it can't answer is retried question by question, so one bad question costs only itself. */
async function answerBatch(rows: Question[], sources: AnswerCitation[], company: string, job: Job, models: (tier: Tier) => ModelProvider): Promise<Outcome[]> {
  const offered = selectSources(rows.map((r) => r.question), sources);
  try {
    const input = { company: { name: company }, sources: offered, questions: rows.map((r, i) => ({ id: `Q${i + 1}`, text: r.question })) };
    const { answers } = await generate(questionnaireAgent, input, { orgId: job.orgId, providerFor: models, log: dbRunLogger(job.orgId) });
    return rows.map((row, i) => {
      const answer = answers.find((a) => a.id === `Q${i + 1}`) ?? null;
      return { row, answer, review: answer ? reviewReason(offered, answer) : "The agent gave no answer.", citations: answer ? offered.filter((s) => answer.citations.includes(s.id)) : [] };
    });
  } catch (error) {
    const secret = error instanceof SecretInPromptError;
    if (!secret && !(error instanceof AgentOutputError)) throw error; // Provider trouble: the queue retries.
    if (rows.length > 1) {
      const each: Outcome[] = [];
      for (const row of rows) each.push(...(await answerBatch([row], sources, company, job, models)));
      return each;
    }
    log("warn", "questionnaire question left to a person", { ...job, secret });
    const review = secret ? "The question or its sources looked like they held a secret, so nothing was sent to the model." : "The agent gave no usable answer.";
    return rows.map((row) => ({ row, answer: null, review, citations: [] }));
  }
}

/**
 * agent.questionnaire: answers the questions still pending, a batch at a time, saving each batch as
 * it lands. Cited, confident answers are ready; everything else waits for a person with the reason.
 * Only pending rows are written, so a retry or a person's review is never overwritten.
 */
export async function answerQuestionnaire(deps: QuestionnaireDeps, job: Job): Promise<QuestionnaireResult> {
  const loaded = await withTenant(job.orgId, async (tx) => {
    const [doc] = await tx.select({ status: documents.status, kind: documents.kind }).from(documents).where(eq(documents.id, job.documentId));
    if (doc?.kind !== "questionnaire_answer" || doc.status !== "drafting") return null;
    const [org] = await tx.select({ name: orgs.name }).from(orgs).where(eq(orgs.id, job.orgId));
    const pending = await tx
      .select({ id: questionnaireAnswers.id, question: questionnaireAnswers.question })
      .from(questionnaireAnswers)
      .where(and(eq(questionnaireAnswers.documentId, job.documentId), eq(questionnaireAnswers.status, "pending")))
      .orderBy(asc(questionnaireAnswers.position));
    return { company: org?.name ?? "The company", pending };
  });
  if (!loaded) return { skipped: "not a questionnaire being drafted" };
  if (!deps.models) {
    await failQuestionnaire(job, "No model is configured on this server, so the agent can't answer.");
    return { failed: "no model configured" };
  }

  const { company, pending } = loaded;
  const now = pending.slice(0, BATCHES_PER_JOB * QUESTION_BATCH);
  const sources = now.length ? await loadSources(deps, job) : [];
  for (let i = 0; i < now.length; i += QUESTION_BATCH) {
    const outcomes = await answerBatch(now.slice(i, i + QUESTION_BATCH), sources, company, job, deps.models);
    await withTenant(job.orgId, async (tx) => {
      for (const { row, answer, review, citations } of outcomes) {
        await tx
          .update(questionnaireAnswers)
          .set({ status: review ? "needs_review" : "ready", answer: answer?.answer ?? "unknown", body: answer?.text ?? "", citations, confidence: answer?.confidence ?? null, reviewReason: review })
          .where(and(eq(questionnaireAnswers.id, row.id), eq(questionnaireAnswers.status, "pending")));
      }
      await notifyEvent(tx, { orgId: job.orgId, type: "questionnaire.updated", ids: [job.documentId] });
    });
  }

  const remaining = pending.length - now.length;
  if (remaining > 0) {
    // The queue's key allows one running and one waiting job per questionnaire: this is the waiting one.
    await sendJob(deps.boss, "agent.questionnaire", job);
  } else {
    await withTenant(job.orgId, async (tx) => {
      await tx.update(documents).set({ status: "draft", error: null }).where(and(eq(documents.id, job.documentId), eq(documents.status, "drafting")));
      await notifyEvent(tx, { orgId: job.orgId, type: "questionnaire.updated", ids: [job.documentId] });
    });
  }
  return { answered: now.length, remaining };
}
