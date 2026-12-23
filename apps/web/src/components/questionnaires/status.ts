import type { BadgeTone } from "@assay/ui";
import type { AnswerRow, QuestionnaireRow } from "@assay/views";

export const ANSWER_LABEL: Record<NonNullable<AnswerRow["answer"]>, string> = { yes: "Yes", no: "No", partial: "Partially", unknown: "Not known" };
export const ANSWER_STATUS: Record<AnswerRow["status"], { label: string; tone: BadgeTone }> = {
  pending: { label: "Answering…", tone: "accent" },
  needs_review: { label: "Needs a person", tone: "warn" },
  ready: { label: "Ready", tone: "pass" },
  approved: { label: "Approved", tone: "pass" },
};

/** Where a questionnaire stands: work left is amber, never red (TDD "one loud thing per screen"). */
export function progressOf(q: Pick<QuestionnaireRow, "status" | "counts" | "total">): { label: string; tone: BadgeTone } {
  if (q.status === "failed") return { label: "Stopped", tone: "warn" };
  if (q.status === "drafting") return { label: `Answering ${q.total - q.counts.pending} of ${q.total}`, tone: "accent" };
  if (q.counts.needs_review > 0) return { label: `${q.counts.needs_review} to review`, tone: "warn" };
  return { label: "Ready to export", tone: "pass" };
}
