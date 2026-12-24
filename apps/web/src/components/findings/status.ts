import type { BadgeTone } from "@assay/ui";
import type { FindingRow } from "@assay/views";

export const STATUS_BADGE: Record<FindingRow["status"], { label: string; tone: BadgeTone }> = {
  open: { label: "Open", tone: "neutral" },
  fix_proposed: { label: "Fix proposed", tone: "accent" },
  resolved: { label: "Resolved", tone: "pass" },
  accepted_risk: { label: "Risk accepted", tone: "neutral" },
};

export const SEVERITY_BADGE: Record<FindingRow["severity"], { label: string; tone: BadgeTone }> = {
  critical: { label: "Critical", tone: "critical" },
  high: { label: "High", tone: "critical" },
  medium: { label: "Medium", tone: "warn" },
  low: { label: "Low", tone: "neutral" },
};

export const EFFORT = { minutes: "A few minutes", hours: "A few hours", days: "A few days" } as const;
