import { z } from "zod";
import type { AgentSpec } from "./generate";
import { backs, claimsIn, LINK } from "./policy-verify";
import { loadPrompt, renderTemplate } from "./prompt-file";
import { AnswerCitation, MAX_ANSWER_WORDS, MIN_CONFIDENCE } from "./questionnaires";

/** Questions per model call: enough to share the sources' tokens, few enough to answer each with care. */
export const QUESTION_BATCH = 5;

export const QuestionnaireInput = z.object({
  company: z.object({ name: z.string().min(1) }),
  sources: z.array(AnswerCitation),
  questions: z.array(z.object({ id: z.string().min(1), text: z.string().min(1).max(2000) })).min(1).max(QUESTION_BATCH),
});
export type QuestionnaireInput = z.infer<typeof QuestionnaireInput>;

export const DraftAnswer = z.object({
  id: z.string(),
  answer: z.enum(["yes", "no", "partial", "unknown"]),
  text: z.string().trim().min(1).max(1500),
  citations: z.array(z.string()).max(12),
  confidence: z.number().min(0).max(1),
});
export type DraftAnswer = z.infer<typeof DraftAnswer>;
export const QuestionnaireDraft = z.object({ answers: z.array(DraftAnswer).max(QUESTION_BATCH) });
export type QuestionnaireDraft = z.infer<typeof QuestionnaireDraft>;

const prompt = loadPrompt("questionnaire");

/**
 * Agent 4 (docs/tdd.md). Its own check is only that each question got one answer. Everything else
 * about an answer is decided per answer by reviewReason(), so one bad answer never costs the batch.
 */
export const questionnaireAgent: AgentSpec<QuestionnaireInput, QuestionnaireDraft> = {
  id: prompt.agent,
  promptVersion: prompt.version,
  tier: "careful",
  temperature: 0.2,
  reasoningEffort: "medium",
  strictSchema: true,
  maxTokens: 4000,
  input: QuestionnaireInput,
  output: QuestionnaireDraft,
  render: (input) => ({ system: prompt.system, user: renderTemplate(prompt.user, input) }),
  check: (input, output) => {
    const got = output.answers.map((a) => a.id);
    const missing = input.questions.filter((q) => got.filter((id) => id === q.id).length !== 1).map((q) => q.id);
    const extra = got.filter((id) => !input.questions.some((q) => q.id === id));
    return [...(missing.length ? [`Give exactly one answer for each of: ${missing.join(", ")}.`] : []), ...(extra.length ? [`These ids weren't asked: ${extra.join(", ")}.`] : [])];
  },
};

const VERDICT = /\bSOC\s*2\b[\w\s-]{0,20}\b(?:compliant|certified|compliance|certification)\b/i;

/**
 * Why a person must look at this answer, or null when it may be filled in. The TDD's rule is no
 * citations or confidence under 0.7; code also catches what a confident model can get wrong: an id
 * that doesn't exist, a "yes" resting on a check that didn't pass, and a detail no cited source has.
 */
export function reviewReason(sources: readonly AnswerCitation[], a: DraftAnswer): string | null {
  if (a.answer === "unknown") return "The sources don't settle this question.";
  const cited = sources.filter((s) => a.citations.includes(s.id));
  if (cited.length === 0) return "The answer cites no source.";
  if (cited.length < new Set(a.citations).size) return "The answer cites a source that doesn't exist.";
  if (a.confidence < MIN_CONFIDENCE) return `The agent's confidence is ${Math.floor(a.confidence * 100)}%, under the 70% needed.`;
  if (VERDICT.test(a.text)) return "The answer makes a SOC 2 compliance claim, which only an auditor can.";
  const notPassing = cited.flatMap((s) => (s.source.kind === "test" && s.source.status !== "pass" ? [s.source.testId] : []));
  if (a.answer === "yes" && notPassing.length) return `The answer is yes, but ${notPassing.join(", ")} isn't passing.`;
  const text = cited.map((s) => s.summary).join(" ");
  const invented = claimsIn(a.text, []).filter((c) => !backs(text, c));
  if (invented.length) return `"${invented.join('", "')}" isn't in the sources cited.`;
  if (LINK.test(a.text)) return "The answer contains a link; check where it goes.";
  const words = a.text.split(/\s+/).length;
  if (words > MAX_ANSWER_WORDS) return `The answer is ${words} words long; keep it to ${MAX_ANSWER_WORDS}.`;
  return null;
}

const MAX_POLICY_SOURCES = 10;
const MAX_ANSWER_SOURCES = 5;
const STOP = new Set("a an and any are as at be by can do does for from has have how if in is it its of on or our that the their there this to we what when where which who with you your please describe provide company organization organisation".split(" "));
// Buyers and policies name the same thing differently.
const SAME: Record<string, string> = { mfa: "multifactor", "2fa": "multifactor", "2sv": "multifactor", authentication: "multifactor", backup: "backup", backups: "backup", restore: "backup", recovery: "backup", vendor: "vendor", vendors: "vendor", supplier: "vendor", suppliers: "vendor", subprocessor: "vendor", subprocessors: "vendor", party: "vendor", parties: "vendor", breach: "incident", breaches: "incident", incidents: "incident", offboarding: "leaver", terminated: "leaver", termination: "leaver", departed: "leaver", leave: "leaver", removing: "leaver", removed: "leaver" };
const stem = (w: string) => SAME[w] ?? w.replace(/(?:ations?|ing|ions?|ed|es|s)$/, "");
const terms = (text: string) => new Set((text.toLowerCase().replace(/multi-factor|two-factor|2-step/g, "multifactor").match(/[a-z0-9]+/g) ?? []).filter((w) => w.length > 1 && !STOP.has(w)).map(stem));

/**
 * The sources one batch of questions gets: every test result (there are at most a few dozen short
 * ones), plus the policy sections and earlier answers sharing the most, and the rarest, words.
 */
export function selectSources(questions: readonly string[], sources: readonly AnswerCitation[]): AnswerCitation[] {
  const indexed = sources.map((s) => ({ s, words: terms(s.summary) }));
  const frequency = new Map<string, number>();
  for (const { words } of indexed) for (const w of words) frequency.set(w, (frequency.get(w) ?? 0) + 1);
  // Best match to any one question, so five questions on five topics each bring their own sources.
  const asked = questions.map(terms);
  const score = (words: Set<string>) => Math.max(...asked.map((q) => [...q].reduce((n, w) => n + (words.has(w) ? Math.log(1 + indexed.length / (frequency.get(w) ?? 1)) : 0), 0)));
  const top = (kind: AnswerCitation["source"]["kind"], max: number) =>
    indexed
      .filter(({ s }) => s.source.kind === kind)
      .map(({ s, words }) => ({ s, score: score(words) }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, max)
      .map((x) => x.s);
  const keep = new Set([...sources.filter((s) => s.source.kind === "test"), ...top("policy", MAX_POLICY_SOURCES), ...top("answer", MAX_ANSWER_SOURCES)]);
  return sources.filter((s) => keep.has(s));
}
