import { z } from "zod";
import type { AgentSpec } from "./generate";
import { PolicyCitation, PolicySection, type PolicyTemplate } from "./policies";
import { PolicyClaims } from "./policy-claims";
import { structuralProblems } from "./policy-verify";
import { loadPrompt, renderTemplate } from "./prompt-file";

export const PolicyInput = z.object({
  policy: z.object({ key: z.string(), title: z.string(), purpose: z.string(), criteria: z.array(z.string()), outline: z.array(z.string()).min(1) }),
  company: z.object({ name: z.string().min(1), headcount: z.number().int().positive().nullable(), stack: z.array(z.string()) }),
  evidence: z.array(PolicyCitation),
});
export type PolicyInput = z.infer<typeof PolicyInput>;

/** The rendered draft the worker stores: what people read and edit. */
export const PolicyDraft = z.object({
  title: z.string().min(1).max(120),
  sections: z.array(PolicySection).min(1).max(12),
  open_questions: z.array(z.string().min(1).max(300)).max(30),
});
export type PolicyDraft = z.infer<typeof PolicyDraft>;

/** A test's latest result, as the worker reads it. */
export type TestFact = {
  testId: string;
  title: string;
  status: "pass" | "fail" | "error" | "not_applicable";
  finishedAt: string;
  resources: number;
  failing: number;
  /** A few scalar settings from the latest evidence payload, e.g. { backupRetentionPeriod: 7 }. */
  observed: Record<string, string | number | boolean>;
  evidenceId: string | null;
  seq: string | null;
};

const INTEGRATION_TEXT = {
  aws: "Assay is connected to the company's AWS account through a read-only IAM role.",
  github: "Assay is connected to the company's GitHub organisation through a read-only GitHub App.",
  google: "Assay is connected to the company's Google Workspace with read-only admin access.",
} as const;
const MAX_OBSERVED = 6;
const RESULT = { pass: "passed", fail: "failed", error: "could not run", not_applicable: "did not apply" } as const;

const SYSTEM_OF: Record<string, string> = { AWS: "AWS", GH: "GitHub", GW: "Google Workspace" };

/** One test's latest result as a citable sentence. */
export function testSummary(t: TestFact): string {
  // Count what the verb says: "failed on 1 of 6" when one failed, never the five that passed.
  const counted = t.status === "fail" ? t.failing : t.resources - t.failing;
  const scope = t.resources > 0 ? ` on ${counted} of ${t.resources} resources` : "";
  const observed = Object.entries(t.observed)
    .slice(0, MAX_OBSERVED)
    .map(([k, v]) => `${k}=${String(v)}`)
    .join(", ");
  const system = SYSTEM_OF[t.testId.slice(0, t.testId.indexOf("-"))] ?? "";
  // Name the system: a sentence about "GitHub" cites this item, so the item must say GitHub.
  return `${system ? `${system} check ` : ""}${t.testId} "${t.title}" ${RESULT[t.status]}${scope} in the latest automated check (${t.finishedAt.slice(0, 10)}).${observed ? ` Observed: ${observed}.` : ""}`;
}

/**
 * The [E1..En] list a draft may cite, built from facts only: the profile the owner entered,
 * the integrations that are connected, and the latest result of each test the policy covers.
 */
export function policyEvidence(input: {
  template: PolicyTemplate;
  profile: { headcount: number | null; stack: string[] };
  integrations: ("aws" | "github" | "google")[];
  tests: TestFact[];
}): PolicyCitation[] {
  const items: Omit<PolicyCitation, "id">[] = [];
  const size = input.profile.headcount ? `${input.profile.headcount} people` : "headcount not given";
  const stack = input.profile.stack.length ? input.profile.stack.join(", ") : "not given";
  items.push({ summary: `Company profile entered by the owner: ${size}; stack: ${stack}.`, source: { kind: "profile" } });
  for (const kind of [...new Set(input.integrations)].sort()) items.push({ summary: INTEGRATION_TEXT[kind], source: { kind: "integration", integration: kind } });
  for (const t of input.tests.filter((t) => input.template.tests.includes(t.testId)).sort((a, b) => a.testId.localeCompare(b.testId))) {
    items.push({ summary: testSummary(t).slice(0, 600), source: { kind: "test", testId: t.testId, status: t.status, evidenceId: t.evidenceId, seq: t.seq } });
  }
  return items.map((item, i) => ({ id: `E${i + 1}`, ...item }));
}

const prompt = loadPrompt("policy");

/**
 * Agent 3 (docs/tdd.md), the writer in the policy pipeline (policy-pipeline.ts): drafts one policy
 * as structured sentences. Its own check is structural only (headings, length); each sentence is
 * then verified by code and judged by a second agent, and only failing sentences are repaired.
 */
export const policyAgent: AgentSpec<PolicyInput, PolicyClaims> = {
  id: prompt.agent,
  promptVersion: prompt.version,
  tier: "careful",
  // A cited document needs thought and little variety: a low-effort first pass was the main cause
  // of rejected drafts in the first live eval.
  temperature: 0.2,
  reasoningEffort: "medium",
  // Constrained decoding: the first live run returned a reply whose sections were split into loose strings.
  strictSchema: true,
  // Reasoning tokens count toward this, and Groq reserves it against tokens-per-minute (8K on small tiers).
  maxTokens: 6000,
  input: PolicyInput,
  output: PolicyClaims,
  render: (input) => ({
    system: prompt.system,
    user: renderTemplate(prompt.user, {
      policy: input.policy,
      outline: input.policy.outline.map((heading) => ({ heading })),
      company: { name: input.company.name, size: input.company.headcount ? `${input.company.headcount} people` : "headcount not given", stack: input.company.stack.length ? input.company.stack : ["not given"] },
      evidence: input.evidence,
    }),
  }),
  check: structuralProblems,
};
