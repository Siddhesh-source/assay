import { z } from "zod";
import { explainAgent, ExplainInput, explainProblems, type Explanation } from "../../src/explain";
import { AgentOutputError, generate, tryJson, type AgentRunRecord } from "../../src/generate";
import type { ModelProvider } from "../../src/provider";

export const EvalCase = z.object({ id: z.string(), input: ExplainInput });
export type EvalCase = z.infer<typeof EvalCase>;

export type CaseResult = { id: string; testId: string; valid: boolean; validFirstTry: boolean; firstTryProblems: string[]; output: Explanation | null; replies: string[] };
export type EvalReport = {
  agent: string;
  promptVersion: string;
  model: string;
  cases: number;
  valid: number;
  validFirstTry: number;
  /** Replies that quoted a value not in observed, before repair. Must be 0 after repair. */
  inventedFirstTry: number;
  tokensIn: number;
  tokensOut: number;
  meanLatencyMs: number;
  passed: boolean;
  results: CaseResult[];
};

/** Runs every case through generate() with the explainer and scores it against the TDD bar. */
export async function runExplainEval(cases: EvalCase[], providerFor: (c: EvalCase) => ModelProvider, opts: { betweenCases?: () => Promise<void> } = {}): Promise<EvalReport> {
  const results: CaseResult[] = [];
  const runs: AgentRunRecord[] = [];
  let model = "";
  for (const [i, c] of cases.entries()) {
    if (i > 0) await opts.betweenCases?.();
    const provider = providerFor(c);
    model = provider.model;
    const replies: string[] = [];
    const recording: ModelProvider = {
      name: provider.name,
      model: provider.model,
      complete: async (req) => {
        const res = await provider.complete(req);
        replies.push(res.text);
        return res;
      },
    };
    let output: Explanation | null = null;
    try {
      output = await generate(explainAgent, c.input, { orgId: "eval", providerFor: () => recording, log: async (r) => void runs.push(r) });
    } catch (error) {
      // A replay whose recording no longer matches the checks runs out of replies: that's a failed case.
      if (!(error instanceof AgentOutputError) && !(error instanceof Error && error.message.includes("ran out of scripted replies"))) throw error;
    }
    const first = explainAgent.output.safeParse(tryJson(replies[0] ?? ""));
    const firstTryProblems = first.success ? explainProblems(c.input, first.data) : ["schema"];
    results.push({ id: c.id, testId: c.input.test.id, valid: output !== null, validFirstTry: replies.length === 1 && output !== null, firstTryProblems, output, replies });
  }
  const valid = results.filter((r) => r.valid).length;
  return {
    agent: explainAgent.id,
    promptVersion: explainAgent.promptVersion,
    model,
    cases: cases.length,
    valid,
    validFirstTry: results.filter((r) => r.validFirstTry).length,
    inventedFirstTry: results.filter((r) => r.firstTryProblems.some((p) => p.includes("isn't in the observed JSON"))).length,
    tokensIn: runs.reduce((n, r) => n + r.usage.tokensIn, 0),
    tokensOut: runs.reduce((n, r) => n + r.usage.tokensOut, 0),
    meanLatencyMs: Math.round(runs.reduce((n, r) => n + r.latencyMs, 0) / Math.max(runs.length, 1)),
    // TDD bar: 100% valid and no invented values in what is kept. (Clarity is rated by a person.)
    passed: valid === cases.length,
    results,
  };
}
