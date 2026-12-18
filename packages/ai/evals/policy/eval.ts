import { z } from "zod";
import { AgentOutputError, type Tier } from "../../src/generate";
import { ProviderError } from "../../src/provider";
import { policyByKey } from "../../src/policies";
import { PolicyInput, policyEvidence, type PolicyDraft } from "../../src/policy";
import { policyAgent } from "../../src/policy";
import { policyJudgeAgent, policyRepairAgent, runPolicyPipeline, type PipelineReport, type TraceEvent } from "../../src/policy-pipeline";
import type { ProblemCode } from "../../src/policy-verify";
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

/** The prompt versions a recording was made with: a change to any agent or skill means re-recording. */
export const PIPELINE_VERSION = [policyAgent, policyJudgeAgent, policyRepairAgent].map((a) => `${a.id}@${a.promptVersion}`).join(" ");

export type CaseResult = {
  id: string;
  policyKey: string;
  drafted: boolean;
  error: string | null;
  report: PipelineReport | null;
  cited: number;
  offered: number;
  questions: number;
  output: PolicyDraft | null;
  replies: string[];
};
export type EvalReport = {
  pipeline: string;
  model: string;
  cases: number;
  drafted: number;
  /** Drafts whose writer got everything right first time, as code and the judge saw it. */
  cleanFirstPass: number;
  /** Share of all sentences that became owner questions because repair couldn't fix them. */
  fallbackRate: number;
  /** What the writer got wrong before repair, summed over cases: where the prompt needs work. */
  firstPassProblems: Partial<Record<ProblemCode, number>>;
  judgedAll: boolean;
  requests: number;
  tokensIn: number;
  tokensOut: number;
  passed: boolean;
  results: CaseResult[];
};

/** At most this share of sentences may end as fallback questions; more means the writer is guessing. */
export const MAX_FALLBACK_RATE = 0.15;

type Options = { betweenCases?: () => Promise<void>; progress?: (line: string) => void; trace?: (caseId: string, event: TraceEvent | { stage: "call"; tier: Tier; model: string; reply: string } | { stage: "attempt"; agent: string; valid: boolean; problems?: unknown; tokensIn: number; tokensOut: number; latencyMs: number }) => void };

/** Runs every case through the policy pipeline and scores it against the T13 bar. */
/** `providerFor` gets each case and tier; all replies of a case are recorded in call order, which replay depends on. */
export async function runPolicyEval(cases: EvalCase[], providerFor: (c: EvalCase, tier: Tier) => ModelProvider, opts: Options = {}): Promise<EvalReport> {
  const results: CaseResult[] = [];
  let model = "";
  let tokensIn = 0;
  let tokensOut = 0;
  for (const [i, c] of cases.entries()) {
    if (i > 0) await opts.betweenCases?.();
    opts.progress?.(`${c.id} (${i + 1}/${cases.length}) ${c.policyKey} for ${c.company.name}`);
    const input = inputFor(c);
    const replies: string[] = [];
    const recording = (tier: Tier): ModelProvider => {
      const provider = providerFor(c, tier);
      if (tier === "careful") model = provider.model;
      return {
      name: provider.name,
      model: provider.model,
      complete: async (req) => {
        const started = Date.now();
        opts.progress?.(`${c.id} call ${replies.length + 1} sent`);
        const res = await provider.complete(req);
        replies.push(res.text);
        tokensIn += res.usage.tokensIn;
        tokensOut += res.usage.tokensOut;
        opts.progress?.(`${c.id} call ${replies.length} answered in ${Math.round((Date.now() - started) / 1000)} s`);
        opts.trace?.(c.id, { stage: "call", tier, model: provider.model, reply: res.text });
        return res;
      },
      };
    };
    let report: PipelineReport | null = null;
    let output: PolicyDraft | null = null;
    let error: string | null = null;
    try {
      ({ report, draft: output } = await runPolicyPipeline(input, {
          orgId: "eval",
          providerFor: recording,
          // Every attempt, with why it was rejected: the trace is where prompt problems show up.
          log: async (r) =>
            opts.trace?.(c.id, { stage: "attempt", agent: r.agent, valid: r.valid, problems: r.valid ? undefined : (r.output as { invalid?: unknown }).invalid, tokensIn: r.usage.tokensIn, tokensOut: r.usage.tokensOut, latencyMs: r.latencyMs }),
        }, { trace: (e) => opts.trace?.(c.id, e) }));
    } catch (e) {
      // A replay whose recording no longer matches runs out of replies: that's a failed case.
      // A provider error fails this case only; a used-up daily quota stops the run (every case would fail).
      const caseOnly = e instanceof AgentOutputError || (e instanceof ProviderError && e.scope !== "day") || (e instanceof Error && e.message.includes("ran out of scripted replies"));
      if (!caseOnly) throw e;
      error = e.message;
    }
    const text = output?.sections.map((s) => s.body_md).join("\n") ?? "";
    const cited = new Set([...text.matchAll(/\[(E\d+)\]/g)].map((m) => m[1])).size;
    results.push({ id: c.id, policyKey: c.policyKey, drafted: output !== null, error, report, cited, offered: input.evidence.length, questions: output?.open_questions.length ?? 0, output, replies });
    opts.progress?.(
      `${c.id} (${i + 1}/${cases.length}) ${output ? `drafted: ${report?.rounds ?? 0} repair round(s), ${report?.fallbacks ?? 0} fallback(s), ${report?.requests ?? 0} requests` : `FAILED: ${error?.slice(0, 120)}`}`,
    );
  }
  const drafted = results.filter((r) => r.drafted);
  const sentences = drafted.reduce((n, r) => n + (r.report?.sentences ?? 0), 0);
  const fallbacks = drafted.reduce((n, r) => n + (r.report?.fallbacks ?? 0), 0);
  const firstPassProblems: Partial<Record<ProblemCode, number>> = {};
  for (const r of drafted) for (const [code, n] of Object.entries(r.report?.firstPass ?? {}) as [ProblemCode, number][]) firstPassProblems[code] = (firstPassProblems[code] ?? 0) + n;
  const fallbackRate = sentences ? fallbacks / sentences : 0;
  return {
    pipeline: PIPELINE_VERSION,
    model,
    cases: cases.length,
    drafted: drafted.length,
    cleanFirstPass: drafted.filter((r) => Object.keys(r.report?.firstPass ?? {}).length === 0).length,
    fallbackRate: Math.round(fallbackRate * 1000) / 1000,
    firstPassProblems,
    judgedAll: drafted.every((r) => r.report?.judged),
    requests: drafted.reduce((n, r) => n + (r.report?.requests ?? 0), 0),
    tokensIn,
    tokensOut,
    // T13 bar: every case drafted and judged, every kept sentence verified (the pipeline guarantees
    // it), every draft cites evidence, and few sentences left as fallback questions.
    passed: drafted.length === cases.length && drafted.every((r) => r.report?.judged && r.cited > 0) && fallbackRate <= MAX_FALLBACK_RATE,
    results,
  };
}
