import type { BadgeTone } from "@assay/ui";
import type { PolicyStatus } from "@assay/views";

/** Red stays for the one urgent finding (TDD): a policy waiting on review is work, not an alarm. */
export const POLICY_STATUS: Record<PolicyStatus, { label: string; tone: BadgeTone }> = {
  not_drafted: { label: "Not drafted", tone: "neutral" },
  drafting: { label: "Drafting…", tone: "accent" },
  draft: { label: "Needs review", tone: "warn" },
  failed: { label: "Draft failed", tone: "warn" },
  approved: { label: "Approved", tone: "pass" },
};
