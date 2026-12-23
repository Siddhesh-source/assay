import { AnswerCitation, sourceLabel } from "@assay/ai/questionnaires";
import type { Answer } from "@assay/db";
import { z } from "zod";
import { toCsv } from "./csv";

type Row = { position: number; question: string; answer: Answer | null; body: string; citations: unknown[] };
const LABEL: Record<Answer, string> = { yes: "Yes", no: "No", partial: "Partially", unknown: "Not known" };

/** What the buyer gets back. An answer with no source was written by a person, and says so. */
export function questionnaireCsv(rows: readonly Row[]): string {
  return toCsv([
    ["No.", "Question", "Answer", "Details", "Source"],
    ...rows.map((r) => {
      const cited = z.array(AnswerCitation).catch([]).parse(r.citations);
      return [String(r.position), r.question, r.answer ? LABEL[r.answer] : "", r.body, cited.map((c) => sourceLabel(c.source)).join("; ") || "Answered by a person"];
    }),
  ]);
}
