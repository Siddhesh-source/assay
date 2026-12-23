import { z } from "zod";
import { explainAgent, ExplainInput, explainProblems, type Explanation } from "../../src/explain";
import { AgentOutputError, generate, tryJson } from "../../src/generate";
import type { ModelProvider } from "../../src/provider";
import { readCases } from "../cli";
import { listen, promptKey } from "../recording";

export const EvalCase = z.object({ id: z.string(), input: ExplainInput });
export type EvalCase = z.infer<typeof EvalCase>;

export const explainEval = {
  set: "explain" as const,
  cases: readCases("explain", z.array(EvalCase)),
  versioned: (c: EvalCase) => ({ id: c.id, version: promptKey("explain"), body: c.input }),
  tier: () => "fast" as const,
  run: runExplainEval,
  lines: (r: EvalReport) => r.results.map((x) => `${x.valid ? "ok " : "BAD"} ${x.id} ${x.testId}${x.validFirstTry ? "" : ` (repaired: ${x.firstTryProblems.join("; ")})`} ${x.output?.headline ?? ""}`),
};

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
  passed: boolean;
  results: CaseResult[];
};

/** Runs every case through generate() with the explainer and scores it against the TDD bar. */
export async function runExplainEval(cases: readonly EvalCase[], providerFor: (c: EvalCase) => ModelProvider): Promise<EvalReport> {
  const results: CaseResult[] = [];
  let model = "";
  for (const c of cases) {
    const provider = providerFor(c);
    model = provider.model;
    const replies: string[] = [];
    const recording = listen(provider, replies);
    let output: Explanation | null = null;
    try {
      output = await generate(explainAgent, c.input, { orgId: "eval", providerFor: () => recording, log: async () => undefined });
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
    // TDD bar: 100% valid and no invented values in what is kept. (Clarity is rated by a person.)
    passed: valid === cases.length,
    results,
  };
}
