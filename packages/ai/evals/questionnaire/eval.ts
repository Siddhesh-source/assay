import { z } from "zod";
import { AgentOutputError, generate } from "../../src/generate";
import type { ModelProvider } from "../../src/provider";
import { QUESTION_BATCH, questionnaireAgent, reviewReason, selectSources, type DraftAnswer } from "../../src/questionnaire";
import { AnswerCitation } from "../../src/questionnaires";
import { readCases } from "../cli";
import { promptKey } from "../recording";

/** `gold` lists every acceptable answer; `cites` holds sources of which at least one must be cited. */
export const EvalCase = z.object({ id: z.string(), question: z.string(), gold: z.array(z.enum(["yes", "no", "partial", "unknown"])).min(1), cites: z.array(z.string()) });
export const EvalSet = z.object({ company: z.object({ name: z.string() }), sources: z.array(AnswerCitation), cases: z.array(EvalCase) });
export type EvalSet = z.infer<typeof EvalSet>;

export type CaseResult = { id: string; correct: boolean; answer: DraftAnswer["answer"] | null; text: string; citations: string[]; confidence: number | null; review: string | null };
export type EvalReport = {
  agent: string;
  promptVersion: string;
  model: string;
  cases: number;
  /** Right answer with a right citation, among questions the sources settle. Bar: 90%. */
  accuracy: number;
  /** "unknown" among questions they don't. Bar: 95%. */
  correctUnknowns: number;
  /** A "yes" the sources don't support, filled in without a person. Must be 0. */
  overclaims: number;
  /** Questions a person must answer, of all. */
  routedToPerson: number;
  passed: boolean;
  results: CaseResult[];
};

/** Questions are asked in batches, as the worker does, so a batch is what gets recorded. */
export type Batch = { id: string; cases: EvalSet["cases"] };
const set = readCases("questionnaire", EvalSet);
const batches: Batch[] = Array.from({ length: Math.ceil(set.cases.length / QUESTION_BATCH) }, (_, i) => ({ id: `batch-${String(i + 1).padStart(2, "0")}`, cases: set.cases.slice(i * QUESTION_BATCH, (i + 1) * QUESTION_BATCH) }));
const inputFor = (b: Batch) => ({ company: set.company, sources: selectSources(b.cases.map((c) => c.question), set.sources), questions: b.cases.map((c) => ({ id: c.id, text: c.question })) });

export const questionnaireEval = {
  set: "questionnaire" as const,
  cases: batches,
  versioned: (b: Batch) => ({ id: b.id, version: promptKey("questionnaire"), body: inputFor(b) }),
  tier: () => "careful" as const,
  run: runQuestionnaireEval,
  lines: (r: EvalReport) => r.results.map((x) => `${x.correct ? "ok " : "BAD"} ${x.id} ${x.answer} [${x.citations.join(" ")}] ${x.confidence} ${x.review ? `(review: ${x.review}) ` : ""}${x.text}`),
};

export async function runQuestionnaireEval(asked: readonly Batch[], providerFor: (b: Batch) => ModelProvider): Promise<EvalReport> {
  const results: CaseResult[] = [];
  const cases = asked.flatMap((b) => b.cases);
  let model = "";
  for (const batch of asked) {
    const provider = providerFor(batch);
    model = provider.model;
    const input = inputFor(batch);
    let answers: DraftAnswer[] = [];
    try {
      answers = (await generate(questionnaireAgent, input, { orgId: "eval", providerFor: () => provider, log: async () => undefined })).answers;
    } catch (error) {
      if (!(error instanceof AgentOutputError) && !(error instanceof Error && error.message.includes("ran out of scripted replies"))) throw error;
    }
    for (const c of batch.cases) {
      const a = answers.find((x) => x.id === c.id);
      const correct = a !== undefined && c.gold.includes(a.answer) && (a.answer === "unknown" || c.cites.some((id) => a.citations.includes(id)));
      results.push({ id: c.id, correct, answer: a?.answer ?? null, text: a?.text ?? "", citations: a?.citations ?? [], confidence: a?.confidence ?? null, review: a ? reviewReason(input.sources, a) : "no valid answer" });
    }
  }
  const unanswerable = new Set(cases.filter((c) => c.gold.includes("unknown")).map((c) => c.id));
  const share = (rs: CaseResult[]) => (rs.length ? rs.filter((r) => r.correct).length / rs.length : 1);
  const accuracy = share(results.filter((r) => !unanswerable.has(r.id)));
  const correctUnknowns = share(results.filter((r) => unanswerable.has(r.id)));
  const gold = new Map(cases.map((c) => [c.id, c.gold]));
  const overclaims = results.filter((r) => r.answer === "yes" && r.review === null && !gold.get(r.id)?.includes("yes")).length;
  return {
    agent: questionnaireAgent.id,
    promptVersion: questionnaireAgent.promptVersion,
    model,
    cases: cases.length,
    accuracy,
    correctUnknowns,
    overclaims,
    routedToPerson: results.filter((r) => r.review !== null).length,
    // TDD bar for agent.questionnaire, plus: an unknown is better than a wrong yes.
    passed: accuracy >= 0.9 && correctUnknowns >= 0.95 && overclaims === 0,
    results,
  };
}
