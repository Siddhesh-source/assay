import { z } from "zod";
import { AgentOutputError, generate, tryJson, type AgentRunRecord } from "../../src/generate";
import { citedIds, confirmMarkers, policyByKey } from "../../src/policies";
import { policyAgent, policyEvidence, policyProblems, PolicyInput, type PolicyDraft } from "../../src/policy";
import type { ModelProvider } from "../../src/provider";

const Scalar = z.union([z.string(), z.number(), z.boolean()]);
const Fact = z.object({
  testId: z.string(),
  title: z.string(),
  status: z.enum(["pass", "fail", "error", "not_applicable"]),
  finishedAt: z.string(),
  resources: z.number().int(),
  failing: z.number().int(),
  observed: z.record(z.string(), Scalar),
  evidenceId: z.string().nullable(),
  seq: z.string().nullable(),
});

/** One company: what the owner entered, what is connected, and the latest results of the policy's tests. */
export const EvalCase = z.object({
  id: z.string(),
  policyKey: z.string(),
  company: z.object({ name: z.string(), headcount: z.number().int().positive().nullable(), stack: z.array(z.string()) }),
  integrations: z.array(z.enum(["aws", "github", "google"])),
  tests: z.array(Fact),
});
export type EvalCase = z.infer<typeof EvalCase>;

/** The same input the worker builds (apps/worker/src/policy.ts). */
export function inputFor(c: EvalCase): PolicyInput {
  const template = policyByKey(c.policyKey);
  if (!template) throw new Error(`${c.id}: unknown policy ${c.policyKey}`);
  const evidence = policyEvidence({ template, profile: c.company, integrations: c.integrations, tests: c.tests });
  return PolicyInput.parse({ policy: { key: template.key, title: template.title, purpose: template.purpose, criteria: template.criteria, outline: template.outline }, company: c.company, evidence });
}

export type CaseResult = {
  id: string;
  policyKey: string;
  valid: boolean;
  validFirstTry: boolean;
  firstTryProblems: string[];
  /** Evidence ids the kept draft cites, out of those offered. */
  cited: number;
  offered: number;
  openQuestions: number;
  words: number;
  output: PolicyDraft | null;
  replies: string[];
};
export type EvalReport = {
  agent: string;
  promptVersion: string;
  model: string;
  cases: number;
  valid: number;
  validFirstTry: number;
  /** First replies that stated something the evidence didn't support. After repair, kept drafts have none. */
  unsupportedFirstTry: number;
  /** Kept drafts in which every claim is cited by evidence that backs it, or left as a question: must be all. */
  citationCoverage: number;
  tokensIn: number;
  tokensOut: number;
  meanLatencyMs: number;
  passed: boolean;
  results: CaseResult[];
};

/** Runs every case through generate() with the policy agent and scores it against the T13 bar. */
export async function runPolicyEval(cases: EvalCase[], providerFor: (c: EvalCase) => ModelProvider, opts: { betweenCases?: () => Promise<void>; progress?: (line: string) => void } = {}): Promise<EvalReport> {
  const results: CaseResult[] = [];
  const runs: AgentRunRecord[] = [];
  let model = "";
  for (const [i, c] of cases.entries()) {
    if (i > 0) await opts.betweenCases?.();
    opts.progress?.(`${c.id} (${i + 1}/${cases.length}) ${c.policyKey} for ${c.company.name}`);
    const input = inputFor(c);
    const provider = providerFor(c);
    model = provider.model;
    const replies: string[] = [];
    const recording: ModelProvider = {
      name: provider.name,
      model: provider.model,
      complete: async (req) => {
        const started = Date.now();
        opts.progress?.(`${c.id} call ${replies.length + 1} sent`);
        const res = await provider.complete(req);
        replies.push(res.text);
        opts.progress?.(`${c.id} call ${replies.length} answered in ${Math.round((Date.now() - started) / 1000)} s`);
        return res;
      },
    };
    let output: PolicyDraft | null = null;
    try {
      output = await generate(policyAgent, input, { orgId: "eval", providerFor: () => recording, log: async (r) => void runs.push(r) });
    } catch (error) {
      if (!(error instanceof AgentOutputError) && !(error instanceof Error && error.message.includes("ran out of scripted replies"))) throw error;
    }
    opts.progress?.(`${c.id} (${i + 1}/${cases.length}) ${output ? "drafted" : "FAILED"}${replies.length > 1 ? " after a repair" : ""}`);
    const first = policyAgent.output.safeParse(tryJson(replies[0] ?? ""));
    const firstTryProblems = first.success ? policyProblems(input, first.data) : ["schema"];
    const text = output?.sections.map((s) => s.body_md).join("\n") ?? "";
    results.push({
      id: c.id,
      policyKey: c.policyKey,
      valid: output !== null,
      validFirstTry: replies.length === 1 && output !== null,
      firstTryProblems,
      cited: new Set(citedIds(text)).size,
      offered: input.evidence.length,
      openQuestions: output ? confirmMarkers(output.sections).length : 0,
      words: text.split(/\s+/).filter(Boolean).length,
      output,
      replies,
    });
  }
  // Re-check what was kept: the bar is the post-check itself, not whatever generate() let through.
  const covered = results.filter((r, i) => r.output && cases[i] && policyProblems(inputFor(cases[i]), r.output).length === 0).length;
  const valid = results.filter((r) => r.output).length;
  return {
    agent: policyAgent.id,
    promptVersion: policyAgent.promptVersion,
    model,
    cases: cases.length,
    valid,
    validFirstTry: results.filter((r) => r.validFirstTry).length,
    unsupportedFirstTry: results.filter((r) => r.firstTryProblems.some((p) => /isn't in the evidence cited by|^Uncited |isn't in the EVIDENCE list/.test(p))).length,
    citationCoverage: valid ? covered / valid : 0,
    tokensIn: runs.reduce((n, r) => n + r.usage.tokensIn, 0),
    tokensOut: runs.reduce((n, r) => n + r.usage.tokensOut, 0),
    meanLatencyMs: Math.round(runs.reduce((n, r) => n + r.latencyMs, 0) / Math.max(runs.length, 1)),
    // T13 bar: every case drafted, and 100% citation coverage in what is kept.
    passed: valid === cases.length && covered === valid,
    results,
  };
}
