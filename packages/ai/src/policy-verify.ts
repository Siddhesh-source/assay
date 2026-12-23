import type { PolicyCitation } from "./policies";
import { eachSentence, wordCount, type PolicyClaims, type PolicySentence } from "./policy-claims";

// The deterministic half of the policy check: everything code can decide without a model.
// What code can't see (a contradiction, a detail with no keyword) goes to the judge agent.

export const MAX_POLICY_WORDS = 900;

export const PROBLEM_CODES = [
  "unknown_cite",
  "fact_without_cite",
  "missing_quote",
  "quote_not_found",
  "unsupported_detail",
  "compliance_claim",
  "format",
  // From the judge agent.
  "contradicted",
  "unsupported",
] as const;
export type ProblemCode = (typeof PROBLEM_CODES)[number];
export type SentenceProblem = { id: string; code: ProblemCode; message: string };

/** What the checks need from the agent's input. */
export type VerifyInput = { policy: { outline: string[] }; company: { stack: string[] }; evidence: PolicyCitation[] };

// Names a policy may only use when cited evidence contains them. The profile's stack is added per input.
const TOOLS = [
  "AWS", "GitHub", "Google Workspace", "Google Cloud", "GCP", "Azure", "S3", "RDS", "IAM", "KMS", "CloudTrail", "GuardDuty",
  "Dependabot", "Okta", "Slack", "Jira", "Linear", "Terraform", "1Password", "Datadog", "Sentry", "PagerDuty", "Kubernetes",
  "Docker", "Cloudflare", "Vercel", "Heroku", "Notion", "Snyk", "Jamf", "Kandji", "Auth0", "Vault", "Splunk", "Opsgenie",
  "Stripe", "Zoom", "Microsoft 365", "Entra ID", "Active Directory", "YubiKey", "FileVault", "BitLocker", "macOS", "Windows",
];
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const word = (s: string) => new RegExp(`(?<!\\w)${escape(s)}(?!\\w)`, "i");

// Whole tokens that would otherwise split into numbers: dates and test ids.
const DATE = /\b\d{4}-\d{2}-\d{2}\b/g;
const TEST_ID = /\b(?:AWS|GH|GW)-\d{2}\b/g;
const NUMBER = /(?<![\w.])\d+(?:\.\d+)?(?![\w.]*[a-z])/gi;
const SETTING = /`([^`]+)`|\b[a-z]+(?:[A-Z][a-z0-9]*)+\b/g;
const NUMBER_WORDS = ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "fourteen", "thirty", "sixty", "ninety"];
const NUMBER_VALUE: Record<string, string> = { one: "1", two: "2", three: "3", four: "4", five: "5", six: "6", seven: "7", eight: "8", nine: "9", ten: "10", eleven: "11", twelve: "12", fourteen: "14", thirty: "30", sixty: "60", ninety: "90" };
const UNIT = "(?:hours?|days?|weeks?|months?|quarters?|years?)";
// A cadence or deadline: the commitments owners most often haven't decided yet.
const CADENCE = new RegExp(
  `\\b(?:hourly|daily|weekly|fortnightly|monthly|quarterly|annually|yearly|semi-annually|biannually)\\b|\\b(?:every|within|each|per|once a|once per|at least once a)\\s+(?:(?:\\d+|${NUMBER_WORDS.join("|")})\\s+)?(?:business\\s+|working\\s+|calendar\\s+)?${UNIT}\\b`,
  "gi",
);
// Who does something: a role the evidence rarely names.
const ROLE = /\b(?:CEO|CTO|CISO|CFO|COO|co-?founders?|founders?|(?<!password )managers?|team leads?|security (?:lead|officer|team|champion)|engineering (?:lead|manager)s?|head of [a-z]+|IT (?:admin(?:istrator)?s?|team)|HR|human resources|compliance officer|on-call engineers?)\b/gi;
// Where something is: regions and sites are classic invented detail.
const LOCATION = /\b(?:regions?|availability zones?|data cent(?:er|re)s?|on-prem(?:ises)?|off-site|offsite|[a-z]{2}-(?:east|west|north|south|central|northeast|southeast)-\d)\b/gi;
const COMPLIANCE = /\b(?:is|are|we're|becomes?|be)\s+(?:fully\s+)?SOC\s*2\s+compliant\b/i;
/** A web address, bare or not. Staff trust what a policy tells them to open, and evidence can be planted. */
export const LINK = /\bhttps?:|\bwww\./i;
const FORMAT = /<[a-z/][^>]*>|^\s*#|\]\(/i;

/**
 * The specific things a sentence asserts that evidence must back: test ids, dates, tools, numbers,
 * settings, cadences, roles and locations. Markers, citations, SOC 2 and criteria ids are ignored.
 */
export function claimsIn(sentence: string, stack: readonly string[]): string[] {
  let text = sentence
    .replace(/\[OWNER TO CONFIRM:[^\]]*\]/gi, " ")
    .replace(/\[E\d+(?:\s*,\s*E\d+)*\]/g, " ")
    .replace(/\bSOC\s*2\b/gi, " ")
    .replace(/\b(?:CC|PI|A|C|P)\d+\.\d+\b/g, " ");
  const ids = [...text.matchAll(TEST_ID)].map((m) => m[0]);
  const dates = [...text.matchAll(DATE)].map((m) => m[0]);
  text = text.replace(TEST_ID, " ").replace(DATE, " ");
  const cadences = [...text.matchAll(CADENCE)].map((m) => m[0].toLowerCase());
  const roles = [...text.matchAll(ROLE)].map((m) => m[0]);
  const locations = [...text.matchAll(LOCATION)].map((m) => m[0].toLowerCase());
  // A cadence or place is one claim: its digits ("24 hours", "us-east-1") aren't counted again.
  text = text.replace(CADENCE, " ").replace(LOCATION, " ");
  const tools = [...new Set([...TOOLS, ...stack])].filter((t) => word(t).test(text));
  const numbers = [...text.matchAll(NUMBER)].map((m) => m[0]);
  const settings = [...text.matchAll(SETTING)].map((m) => m[1] ?? m[0]).filter((s) => !tools.some((t) => t.toLowerCase() === s.toLowerCase()));
  return [...new Set([...ids, ...dates, ...tools, ...numbers, ...settings, ...cadences, ...roles, ...locations])];
}

/** Does the cited text back this claim? */
export function backs(cited: string, claim: string): boolean {
  const plain = cited.replace(DATE, " ").replace(TEST_ID, " ");
  if (/^\d+(?:\.\d+)?$/.test(claim)) return [...plain.matchAll(/\d+(?:\.\d+)?/g)].some((m) => m[0] === claim);
  const amount = new RegExp(`(\\d+|${NUMBER_WORDS.join("|")})\\s+(?:business\\s+|working\\s+|calendar\\s+)?(hour|day|week|month|quarter|year)`, "i").exec(claim);
  if (amount) {
    const n = NUMBER_VALUE[(amount[1] ?? "").toLowerCase()] ?? amount[1] ?? "";
    return new RegExp(`(?<![\\d.])${escape(n)}\\+?\\s*(?:\\w+\\s+)?${amount[2]}`, "i").test(plain) || word(claim).test(cited);
  }
  return word(claim).test(cited);
}

const normal = (s: string) =>
  s
    .toLowerCase()
    .replace(/[\u2018\u2019\u201c\u201d"'`]/g, "")
    .replace(/[\u2010-\u2015]/g, "-")
    .replace(/\s+/g, " ")
    .replace(/^[\s.,;:]+|[\s.,;:]+$/g, "");

/** Every problem code can see in one sentence. */
export function verifySentence(input: VerifyInput, s: PolicySentence, id: string): SentenceProblem[] {
  const problems: SentenceProblem[] = [];
  const byId = new Map(input.evidence.map((e) => [e.id, e.summary]));
  const quoteText = s.text.slice(0, 120);
  const unknown = s.cites.filter((c) => !byId.has(c));
  if (unknown.length) problems.push({ id, code: "unknown_cite", message: `${unknown.join(", ")} isn't in the EVIDENCE list.` });
  if (FORMAT.test(s.text) || LINK.test(`${s.text} ${s.question ?? ""}`)) problems.push({ id, code: "format", message: "Plain sentences only: no headings, links or HTML." });
  if (COMPLIANCE.test(s.text)) problems.push({ id, code: "compliance_claim", message: 'Don\'t say the company is "SOC 2 compliant"; only an auditor decides that.' });

  const known = s.cites.filter((c) => byId.has(c));
  const cited = known.map((c) => byId.get(c) ?? "").join(" ");
  if (s.kind === "fact") {
    if (s.cites.length === 0) problems.push({ id, code: "fact_without_cite", message: `A fact needs the evidence it comes from: "${quoteText}".` });
    else if (!s.quote) problems.push({ id, code: "missing_quote", message: `A fact needs a quote: the words in the cited evidence that back "${quoteText}".` });
    else if (known.length && !known.some((c) => normal(byId.get(c) ?? "").includes(normal(s.quote ?? "")))) {
      problems.push({ id, code: "quote_not_found", message: `The quote "${s.quote.slice(0, 80)}" isn't in ${known.join(", ")}. Copy words from the evidence exactly.` });
    }
  }
  const unsupported = claimsIn(s.text, input.company.stack).filter((c) => !backs(cited, c));
  if (unsupported.length) {
    problems.push({
      id,
      code: "unsupported_detail",
      message: known.length
        ? `"${unsupported.join('", "')}" isn't in the evidence cited (${known.join(", ")}) by "${quoteText}". Cite the item that says it, drop the detail, or ask the owner.`
        : `"${unsupported.join('", "')}" in "${quoteText}" comes from no evidence. Cite the item that says it, drop the detail, or ask the owner.`,
    });
  }
  return problems;
}

/** Problems with the draft as a whole: these send the draft back to its writer. */
export function structuralProblems(input: VerifyInput, claims: PolicyClaims): string[] {
  const problems: string[] = [];
  const headings = claims.sections.map((s) => s.heading.toLowerCase());
  const missing = input.policy.outline.filter((h) => !headings.includes(h.toLowerCase()));
  if (missing.length) problems.push(`Use exactly the OUTLINE headings; missing: ${missing.join(", ")}.`);
  const words = wordCount(claims);
  if (words > MAX_POLICY_WORDS) problems.push(`The draft has ${words} words; keep it under ${MAX_POLICY_WORDS}.`);
  return problems;
}

export function verifyClaims(input: VerifyInput, claims: PolicyClaims): SentenceProblem[] {
  return [...eachSentence(claims)].flatMap(({ id, sentence }) => verifySentence(input, sentence, id));
}

export const countByCode = (problems: readonly { code: ProblemCode }[]): Partial<Record<ProblemCode, number>> =>
  problems.reduce<Partial<Record<ProblemCode, number>>>((acc, p) => ({ ...acc, [p.code]: (acc[p.code] ?? 0) + 1 }), {});
