import { z } from "zod";

// What a questionnaire answer is, shared with the views and the web. Data only: no model gateway.

/** Below this the agent's answer goes to a person (docs/tdd.md, Agent 4). */
export const MIN_CONFIDENCE = 0.7;
export const MAX_ANSWER_WORDS = 60;

/** An approved policy's section, a control test's latest result, or an answer a person approved before. */
export const AnswerSource = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("policy"), policyKey: z.string().min(1), title: z.string(), version: z.number().int(), heading: z.string() }),
  z.object({ kind: z.literal("test"), testId: z.string().min(1), status: z.enum(["pass", "fail", "error", "not_applicable"]), evidenceId: z.uuid().nullable(), seq: z.string().nullable() }),
  z.object({ kind: z.literal("answer"), documentId: z.uuid(), title: z.string() }),
]);
export type AnswerSource = z.infer<typeof AnswerSource>;

/** One source an answer may cite: the exact text the agent saw, and where it came from. */
export const AnswerCitation = z.object({ id: z.string().regex(/^[PTA]\d+$/), summary: z.string().min(1).max(1600), source: AnswerSource });
export type AnswerCitation = z.infer<typeof AnswerCitation>;

/** How a source is named to people, in the review screen and the export. */
export function sourceLabel(source: AnswerSource): string {
  if (source.kind === "policy") return `${source.title} v${source.version}, ${source.heading}`;
  if (source.kind === "test") return `Check ${source.testId}${source.seq ? `, evidence #${source.seq}` : ""}`;
  return `Earlier answer in ${source.title}`;
}
