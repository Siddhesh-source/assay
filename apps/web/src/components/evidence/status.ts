import type { BadgeTone } from "@assay/ui";
import type { EvidenceRecord } from "@assay/views";

/** A failed run is evidence too, not an alarm here: red stays for the one urgent finding (TDD). */
export const RUN_STATUS: Record<EvidenceRecord["status"], { label: string; tone: BadgeTone }> = {
  pass: { label: "Passed", tone: "pass" },
  fail: { label: "Failed", tone: "warn" },
  error: { label: "Couldn't run", tone: "neutral" },
  not_applicable: { label: "Not applicable", tone: "neutral" },
};
