import { z } from "zod";
import { AgentOutputError, generate, type AgentRunRecord } from "../../src/generate";
import type { ModelProvider } from "../../src/provider";
import { QUESTION_BATCH, questionnaireAgent, reviewReason, selectSources, type DraftAnswer } from "../../src/questionnaire";
import { AnswerCitation } from "../../src/questionnaires";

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
  tokensIn: number;
  tokensOut: number;
  passed: boolean;
  results: CaseResult[];
  /** Raw replies per batch, for the recording. */
  replies: string[][];
};

export async function runQuestionnaireEval(set: EvalSet, providerFor: (batch: number) => ModelProvider): Promise<EvalReport> {
  const results: CaseResult[] = [];
  const runs: AgentRunRecord[] = [];
  const replies: string[][] = [];
  let model = "";
  for (let start = 0; start < set.cases.length; start += QUESTION_BATCH) {
    const batch = set.cases.slice(start, start + QUESTION_BATCH);
    const provider = providerFor(replies.length);
    model = provider.model;
    const said: string[] = [];
    replies.push(said);
    const recording: ModelProvider = {
      name: provider.name,
      model: provider.model,
      complete: async (req) => {
        const res = await provider.complete(req);
        said.push(res.text);
        return res;
      },
    };
    const sources = selectSources(batch.map((c) => c.question), set.sources);
    let answers: DraftAnswer[] = [];
    try {
      const input = { company: set.company, sources, questions: batch.map((c) => ({ id: c.id, text: c.question })) };
      answers = (await generate(questionnaireAgent, input, { orgId: "eval", providerFor: () => recording, log: async (r) => void runs.push(r) })).answers;
    } catch (error) {
      if (!(error instanceof AgentOutputError) && !(error instanceof Error && error.message.includes("ran out of scripted replies"))) throw error;
    }
    for (const c of batch) {
      const a = answers.find((x) => x.id === c.id);
      const correct = a !== undefined && c.gold.includes(a.answer) && (a.answer === "unknown" || c.cites.some((id) => a.citations.includes(id)));
      results.push({ id: c.id, correct, answer: a?.answer ?? null, text: a?.text ?? "", citations: a?.citations ?? [], confidence: a?.confidence ?? null, review: a ? reviewReason(sources, a) : "no valid answer" });
    }
  }
  const unanswerable = new Set(set.cases.filter((c) => c.gold.includes("unknown")).map((c) => c.id));
  const share = (rs: CaseResult[]) => (rs.length ? rs.filter((r) => r.correct).length / rs.length : 1);
  const accuracy = share(results.filter((r) => !unanswerable.has(r.id)));
  const correctUnknowns = share(results.filter((r) => unanswerable.has(r.id)));
  const gold = new Map(set.cases.map((c) => [c.id, c.gold]));
  const overclaims = results.filter((r) => r.answer === "yes" && r.review === null && !gold.get(r.id)?.includes("yes")).length;
  return {
    agent: questionnaireAgent.id,
    promptVersion: questionnaireAgent.promptVersion,
    model,
    cases: set.cases.length,
    accuracy,
    correctUnknowns,
    overclaims,
    routedToPerson: results.filter((r) => r.review !== null).length,
    tokensIn: runs.reduce((n, r) => n + r.usage.tokensIn, 0),
    tokensOut: runs.reduce((n, r) => n + r.usage.tokensOut, 0),
    // TDD bar for agent.questionnaire, plus: an unknown is better than a wrong yes.
    passed: accuracy >= 0.9 && correctUnknowns >= 0.95 && overclaims === 0,
    results,
    replies,
  };
}
