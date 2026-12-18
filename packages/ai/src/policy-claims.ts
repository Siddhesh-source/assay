import { z } from "zod";
import type { PolicySection } from "./policies";

// The policy agent writes sentences, not prose: each one says what kind of statement it is, which
// evidence it cites and, for a fact, the words in that evidence that back it. Code turns them into
// the markdown people edit, so a citation can never be misplaced and every fact can be checked.

export const SENTENCE_KINDS = ["fact", "rule", "question"] as const;
export type SentenceKind = (typeof SENTENCE_KINDS)[number];

const CITE = /\[(E\d+(?:\s*,\s*E\d+)*)\]/g;
const MARKER = /\[OWNER TO CONFIRM:\s*([^\]]+)\]/i;
const clean = (s: string) => s.replace(/\s+/g, " ").replace(/\s+([.,;:!?])/g, "$1").trim();
const bracketless = (s: string) => clean(s.replace(/[[\]]/g, ""));

const RawSentence = z.object({
  text: z.string().max(600).nullish(),
  kind: z.enum(SENTENCE_KINDS),
  cites: z.array(z.string().trim().regex(/^E\d+$/)).max(6).nullish(),
  quote: z.string().max(400).nullish(),
  question: z.string().max(300).nullish(),
  bullet: z.boolean().nullish(),
});

/**
 * One sentence, normalised: models put "[E2]" or an OWNER TO CONFIRM marker in the text even when
 * told not to. Those are safe to move into their fields, so they're moved rather than rejected.
 */
export const PolicySentence = RawSentence.transform((raw) => {
  let text = raw.text ?? "";
  const cites = new Set(raw.cites ?? []);
  for (const m of text.matchAll(CITE)) for (const id of (m[1] ?? "").split(/\s*,\s*/)) cites.add(id);
  text = text.replace(CITE, " ");
  let question = raw.question ? bracketless(raw.question) : "";
  let kind: SentenceKind = raw.kind;
  const marker = MARKER.exec(text);
  if (marker) {
    question ||= bracketless(marker[1] ?? "");
    kind = "question";
    text = text.replace(MARKER, " ");
  }
  text = clean(text);
  if (kind === "question" && !question && text) [question, text] = [bracketless(text), ""];
  const quote = raw.quote ? clean(raw.quote) : "";
  return { text, kind, cites: [...cites], quote: quote || undefined, question: question || undefined, bullet: raw.bullet ?? false };
});
export type PolicySentence = z.output<typeof PolicySentence>;

export const PolicyClaims = z.object({
  title: z.string().trim().min(1).max(120),
  sections: z.array(z.object({ heading: z.string().trim().min(1).max(120), sentences: z.array(PolicySentence).min(1).max(40) })).min(1).max(12),
});
export type PolicyClaims = z.output<typeof PolicyClaims>;

/** Stable id of a sentence for the judge and repair agents: "s<section>.<sentence>". */
export const sentenceId = (section: number, sentence: number) => `s${section}.${sentence}`;

export function* eachSentence(claims: PolicyClaims): Generator<{ id: string; section: number; index: number; sentence: PolicySentence }> {
  for (const [section, s] of claims.sections.entries()) for (const [index, sentence] of s.sentences.entries()) yield { id: sentenceId(section, index), section, index, sentence };
}

/** "We back up daily [E2]." / "Restores are tested [OWNER TO CONFIRM: how often?]." */
export function renderSentence(s: PolicySentence): string {
  const marker = s.kind === "question" && s.question ? `[OWNER TO CONFIRM: ${s.question}]` : "";
  const tail = [s.cites.map((id) => `[${id}]`).join(" "), marker].filter(Boolean).join(" ");
  if (!s.text) return tail;
  if (!tail) return /[.!?]$/.test(s.text) ? s.text : `${s.text}.`;
  const m = /^([\s\S]*?)([.!?]*)$/.exec(s.text);
  return `${m?.[1] ?? s.text} ${tail}${m?.[2] || "."}`;
}

/** Paragraphs from consecutive sentences, "- " lists from consecutive bullets. */
export function renderBody(sentences: readonly PolicySentence[]): string {
  const blocks: string[] = [];
  let run: string[] = [];
  let bullets = false;
  const flush = () => {
    if (run.length) blocks.push(bullets ? run.map((l) => `- ${l}`).join("\n") : run.join(" "));
    run = [];
  };
  for (const s of sentences) {
    if (s.bullet !== bullets) flush();
    bullets = s.bullet;
    run.push(renderSentence(s));
  }
  flush();
  return blocks.join("\n\n");
}

export type RenderedPolicy = { title: string; sections: PolicySection[]; open_questions: string[] };

export function renderClaims(claims: PolicyClaims): RenderedPolicy {
  const questions = claims.sections.flatMap((s) => s.sentences.filter((x) => x.kind === "question" && x.question).map((x) => x.question ?? ""));
  return {
    title: claims.title,
    sections: claims.sections.map((s) => ({ heading: s.heading, body_md: renderBody(s.sentences) })),
    open_questions: [...new Set(questions)],
  };
}

/** Words the reader sees, citations and markers aside. */
export const wordCount = (claims: PolicyClaims) =>
  claims.sections.reduce((n, s) => n + s.sentences.reduce((m, x) => m + `${x.text} ${x.question ?? ""}`.split(/\s+/).filter(Boolean).length, 0), 0);
