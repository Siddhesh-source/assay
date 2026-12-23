// Client-safe copy of @assay/db's EVENT_TYPES (a test keeps them equal).
export const LIVE_EVENT_TYPES = ["run.finished", "finding.changed", "remediation.updated", "policy.updated", "questionnaire.updated", "slack.updated"] as const;
export type LiveEventType = (typeof LIVE_EVENT_TYPES)[number];
export type LiveEvent = { type: LiveEventType; ids: string[]; more: boolean };
