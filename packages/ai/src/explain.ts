import { z } from "zod";
import type { AgentSpec } from "./generate";
import { loadPrompt, renderTemplate } from "./prompt-file";

export const ExplainInput = z.object({
  test: z.object({ id: z.string().min(1), title: z.string().min(1), criteria: z.array(z.string()).min(1) }),
  result: z.object({ resourceRef: z.string().min(1), observed: z.record(z.string(), z.unknown()) }),
});
export type ExplainInput = z.infer<typeof ExplainInput>;

export const Explanation = z.object({
  headline: z.string().min(1).max(70),
  why_it_matters: z.string().min(1).max(600),
  what_we_saw: z.string().min(1).max(600),
  auditor_angle: z.string().min(1).max(600),
  effort: z.enum(["minutes", "hours", "days"]),
});
export type Explanation = z.infer<typeof Explanation>;

type Observed = { keys: Set<string>; terms: string[] };

/** Every key (case kept) and every key and scalar value as a lowercased term. */
function collect(value: unknown, into: Observed = { keys: new Set(), terms: [] }): Observed {
  if (value === null || typeof value !== "object") {
    into.terms.push(String(value).toLowerCase());
    return into;
  }
  for (const [k, v] of Object.entries(value)) {
    if (!Array.isArray(value)) {
      into.keys.add(k);
      into.terms.push(k.toLowerCase());
    }
    collect(v, into);
  }
  return into;
}

/** Values the reply quotes: `backticks`, "double quotes", and 'single quotes' after = or :. */
function quoted(text: string): string[] {
  return [...text.matchAll(/`([^`]+)`|"([^"]+)"|(?<=[=:]\s?)'([^']+)'/g)].map((m) => (m[1] ?? m[2] ?? m[3] ?? "").trim()).filter(Boolean);
}

/** Field names it mentions: camelCase words and dotted paths of them. */
function fieldNames(text: string): string[] {
  return [...text.matchAll(/\b[a-z][a-z0-9]*(?:[A-Z][a-z0-9]*)+(?:\.[a-zA-Z][a-zA-Z0-9]*)*\b/g)].flatMap((m) => m[0].split("."));
}

/**
 * The eval's "no invented values", for one explanation:
 * - every quoted value comes from observed or the resource (`field=value` is checked part by part);
 * - every field name it mentions is a key in observed;
 * - every number in the headline and what_we_saw appears in observed or the resource.
 */
export function inventedValues(input: ExplainInput, out: Explanation): string[] {
  const observed = collect(input.result.observed);
  const terms = [...observed.terms, input.result.resourceRef.toLowerCase()];
  const known = (s: string) => {
    const v = s.toLowerCase().replace(/^[[{(#]+|[\]}),.;]+$/g, "");
    return v.length === 0 || terms.some((t) => t === v || t.includes(v));
  };
  const badQuotes = quoted(out.what_we_saw).filter((q) => !known(q) && !q.split(/\s*[=:]\s*/).every(known));
  const badFields = fieldNames(out.what_we_saw).filter((f) => !observed.keys.has(f));
  // Whole numbers only: the 3 in "s3" or a hash's digits don't count as an observed number.
  const wholeNumbers = (s: string) => [...s.matchAll(/(?<![a-z\d])\d+(?:\.\d+)?(?![a-z\d])/gi)].map((m) => m[0]);
  const observedNumbers = new Set(terms.flatMap(wholeNumbers));
  // An array index like activeKeys[0] points into observed; it isn't a value.
  // Tokens copied from an observed value (e.g. the date part of a timestamp) are observed too.
  const stated = `${out.headline} ${out.what_we_saw}`
    .replace(/\[\d+\]/g, "")
    .split(/[\s,;()]+/)
    .filter((tok) => {
      const t = tok.toLowerCase().replace(/^[^a-z\d]+|[^a-z\d]+$/g, "");
      return !(t.length >= 4 && terms.some((term) => term.includes(t)));
    })
    .join(" ");
  const badNumbers = wholeNumbers(stated).filter((n) => !observedNumbers.has(n));
  return [...new Set([...badQuotes, ...badFields, ...badNumbers])];
}

const CRITERION_ID = /\b(?:CC|PI|A|C|P)\d+\.\d+\b/;
const SAYS_UNREADABLE = /\b(?:couldn['’]t|could not|can['’]t|cannot|unable|unreadable|not readable|denied|no access|permission)\b/i;

export function explainProblems(input: ExplainInput, out: Explanation): string[] {
  const problems = inventedValues(input, out).map((v) => `"${v}" isn't in the observed JSON. Quote only observed field names and values.`);
  if (CRITERION_ID.test(out.headline)) problems.push("headline must not contain criteria ids.");
  const all = [out.headline, out.why_it_matters, out.what_we_saw, out.auditor_angle].join(" ");
  if (/\bcompliant\b|\bcompliance status\b/i.test(all)) problems.push('Don\'t say whether the company is or isn\'t "compliant"; only an auditor decides that.');
  // An unreadable resource is a fail because we couldn't check it, not evidence that it's off.
  const unreadable = input.result.observed.unreadable;
  const admits = (h: string, why: string) => SAYS_UNREADABLE.test(h) || h.toLowerCase().includes(why.toLowerCase());
  if (typeof unreadable === "string" && unreadable && !admits(out.headline, unreadable)) {
    problems.push(`observed.unreadable is "${unreadable}": we couldn't read this resource. The headline must say that, not guess its setting.`);
  }
  return problems;
}

const prompt = loadPrompt("explain");

/** Agent 1 (docs/tdd.md): explains one failing check from its observed values only. */
export const explainAgent: AgentSpec<ExplainInput, Explanation> = {
  id: prompt.agent,
  promptVersion: prompt.version,
  tier: "fast",
  temperature: 0.2,
  // Room for a reasoning model's hidden tokens as well as the short JSON.
  maxTokens: 2000,
  input: ExplainInput,
  output: Explanation,
  render: (input) => ({ system: prompt.system, user: renderTemplate(prompt.user, input) }),
  check: explainProblems,
};
