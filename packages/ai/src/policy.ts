import { z } from "zod";
import type { AgentSpec } from "./generate";
import { citedIds, CONFIRM_MARKER, PolicyCitation, PolicySection, type PolicyTemplate } from "./policies";
import { loadPrompt, renderTemplate } from "./prompt-file";

export const MAX_POLICY_WORDS = 900;

export const PolicyInput = z.object({
  policy: z.object({ key: z.string(), title: z.string(), purpose: z.string(), criteria: z.array(z.string()), outline: z.array(z.string()).min(1) }),
  company: z.object({ name: z.string().min(1), headcount: z.number().int().positive().nullable(), stack: z.array(z.string()) }),
  evidence: z.array(PolicyCitation),
});
export type PolicyInput = z.infer<typeof PolicyInput>;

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

/**
 * The [E1..En] list a draft may cite, built from facts only: the profile the owner entered,
 * the integrations that are connected, and the latest result of each test the policy covers.
 */
const SYSTEM_OF: Record<string, string> = { AWS: "AWS", GH: "GitHub", GW: "Google Workspace" };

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
    const scope = t.resources > 0 ? ` on ${t.resources - t.failing} of ${t.resources} resources` : "";
    const observed = Object.entries(t.observed)
      .slice(0, MAX_OBSERVED)
      .map(([k, v]) => `${k}=${String(v)}`)
      .join(", ");
    const system = SYSTEM_OF[t.testId.slice(0, t.testId.indexOf("-"))] ?? "";
    // Name the system: a sentence about "GitHub" cites this item, so the item must say GitHub.
    const summary = `${system ? `${system} check ` : ""}${t.testId} "${t.title}" ${RESULT[t.status]}${scope} in the latest automated check (${t.finishedAt.slice(0, 10)}).${observed ? ` Observed: ${observed}.` : ""}`;
    items.push({ summary: summary.slice(0, 600), source: { kind: "test", testId: t.testId, status: t.status, evidenceId: t.evidenceId, seq: t.seq } });
  }
  return items.map((item, i) => ({ id: `E${i + 1}`, ...item }));
}

// Names a policy may only use when cited evidence contains them. The profile's stack is added per input.
const TOOLS = [
  "AWS", "GitHub", "Google Workspace", "Google Cloud", "GCP", "Azure", "S3", "RDS", "IAM", "KMS", "CloudTrail", "GuardDuty",
  "Dependabot", "Okta", "Slack", "Jira", "Linear", "Terraform", "1Password", "Datadog", "Sentry", "PagerDuty", "Kubernetes",
  "Docker", "Cloudflare", "Vercel", "Heroku", "Notion", "Snyk", "Jamf", "Kandji", "Auth0", "Vault", "Splunk", "Opsgenie",
];
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const sentences = (md: string) =>
  md
    .split(/\n+/)
    .flatMap((line) => line.replace(/^\s*[-*]\s+/, "").split(/(?<=[.!?])\s+(?=[A-Z[])/))
    .map((s) => s.trim())
    .filter(Boolean);

// Whole tokens that would otherwise split into numbers: dates and test ids.
const DATE = /\b\d{4}-\d{2}-\d{2}\b/g;
const TEST_ID = /\b(?:AWS|GH|GW)-\d{2}\b/g;

/** What a sentence states that must come from cited evidence: test ids, dates, tool names, numbers and settings. */
export function claimsIn(sentence: string, stack: readonly string[]): string[] {
  let text = sentence
    .replace(CONFIRM_MARKER, " ")
    .replace(/\[E\d+(?:\s*,\s*E\d+)*\]/g, " ")
    .replace(/\bSOC\s*2\b/gi, " ")
    .replace(/\b(?:CC|PI|A|C|P)\d+\.\d+\b/g, " ");
  const ids = [...text.matchAll(TEST_ID)].map((m) => m[0]);
  const dates = [...text.matchAll(DATE)].map((m) => m[0]);
  text = text.replace(TEST_ID, " ").replace(DATE, " ");
  const tools = [...new Set([...TOOLS, ...stack])].filter((t) => new RegExp(`(?<!\\w)${escape(t)}(?!\\w)`, "i").test(text));
  const numbers = [...text.matchAll(NUMBER)].map((m) => m[0]);
  const settings = [...text.matchAll(/`([^`]+)`|\b[a-z]+(?:[A-Z][a-z0-9]*)+\b/g)].map((m) => m[1] ?? m[0]);
  return [...new Set([...ids, ...dates, ...tools, ...numbers, ...settings])];
}

const NUMBER = /(?<![\w.])\d+(?:\.\d+)?(?![\w.]*[a-z])/gi;

/** Does the cited text back this claim? Numbers as whole tokens, names and settings as whole words. */
function backs(cited: string, claim: string): boolean {
  if (/^\d+(?:\.\d+)?$/.test(claim)) return [...cited.replace(DATE, " ").replace(TEST_ID, " ").matchAll(/\d+(?:\.\d+)?/g)].some((m) => m[0] === claim);
  return new RegExp(`(?<!\\w)${escape(claim)}(?!\\w)`, "i").test(cited);
}

/**
 * The TDD's post-check: every citation exists, and a sentence that names a tool, number or setting
 * cites evidence that contains it. Also the outline, the length and no compliance verdicts.
 */
export function policyProblems(input: PolicyInput, out: PolicyDraft): string[] {
  const problems: string[] = [];
  const byId = new Map(input.evidence.map((e) => [e.id, e.summary]));
  const headings = out.sections.map((s) => s.heading.trim().toLowerCase());
  const missing = input.policy.outline.filter((h) => !headings.includes(h.toLowerCase()));
  if (missing.length) problems.push(`Use exactly the OUTLINE headings; missing: ${missing.join(", ")}.`);
  const words = out.sections.reduce((n, s) => n + s.body_md.split(/\s+/).filter(Boolean).length, 0);
  if (words > MAX_POLICY_WORDS) problems.push(`The draft has ${words} words; keep it under ${MAX_POLICY_WORDS}.`);
  for (const section of out.sections) {
    if (/<[a-z/][^>]*>|^#|\]\(/im.test(section.body_md)) problems.push(`"${section.heading}" uses headings, links or HTML; use paragraphs and "- " lists only.`);
    for (const sentence of sentences(section.body_md)) {
      const ids = citedIds(sentence);
      const unknown = ids.filter((id) => !byId.has(id));
      if (unknown.length) problems.push(`${unknown.join(", ")} isn't in the EVIDENCE list: "${sentence.slice(0, 120)}"`);
      const cited = ids.map((id) => byId.get(id) ?? "").join(" ");
      const unsupported = claimsIn(sentence, input.company.stack).filter((c) => !backs(cited, c));
      if (unsupported.length) {
        problems.push(
          ids.length
            ? `"${unsupported.join('", "')}" isn't in the evidence cited by: "${sentence.slice(0, 120)}". Cite the item that contains it or use an OWNER TO CONFIRM marker.`
            : `Uncited "${unsupported.join('", "')}" in: "${sentence.slice(0, 120)}". Cite evidence that contains it or use an OWNER TO CONFIRM marker.`,
        );
      }
    }
  }
  const all = out.sections.map((s) => s.body_md).join(" ");
  if (/\b(?:is|are|we're|becomes?|be)\s+(?:fully\s+)?SOC\s*2\s+compliant\b/i.test(all)) problems.push('Don\'t say the company is "SOC 2 compliant"; only an auditor decides that.');
  return problems;
}

const prompt = loadPrompt("policy");

/** Agent 3 (docs/tdd.md): drafts one policy, citing evidence for every fact about the company. */
export const policyAgent: AgentSpec<PolicyInput, PolicyDraft> = {
  id: prompt.agent,
  promptVersion: prompt.version,
  tier: "careful",
  temperature: 0.5,
  maxTokens: 6000,
  input: PolicyInput,
  output: PolicyDraft,
  render: (input) => ({
    system: prompt.system,
    user: renderTemplate(prompt.user, {
      policy: input.policy,
      outline: input.policy.outline.map((heading) => ({ heading })),
      company: { name: input.company.name, size: input.company.headcount ? `${input.company.headcount} people` : "headcount not given", stack: input.company.stack.length ? input.company.stack : ["not given"] },
      evidence: input.evidence,
    }),
  }),
  check: policyProblems,
};
