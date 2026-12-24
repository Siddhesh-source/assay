import type { Severity } from "@assay/ui";

export const STATUS_OPTIONS = [
  { value: "active", label: "Needs attention" },
  { value: "open", label: "Open" },
  { value: "fix_proposed", label: "Fix proposed" },
  { value: "resolved", label: "Resolved" },
  { value: "accepted_risk", label: "Risk accepted" },
  { value: "all", label: "All" },
] as const;
export type StatusFilter = (typeof STATUS_OPTIONS)[number]["value"];

export const SEVERITY_OPTIONS = [
  { value: "", label: "Any severity" },
  { value: "critical,high", label: "Critical and high" },
  { value: "critical", label: "Critical" },
  { value: "high", label: "High" },
  { value: "medium", label: "Medium" },
  { value: "low", label: "Low" },
] as const;

const SEVERITIES: readonly Severity[] = ["critical", "high", "medium", "low"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The findings screen's URL state: filters plus the finding open in the drawer. */
export type FindingsParams = { status: StatusFilter; severity: Severity[]; f: string | null; /** Opens the drawer on the proposed fix instead of the details. */ fix?: boolean };

type Raw = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** Lenient: an unknown value falls back to the default instead of failing the page. */
export function parseFindingsParams(raw: Raw): FindingsParams {
  const status = STATUS_OPTIONS.find((o) => o.value === one(raw.status))?.value ?? "active";
  const severity = (one(raw.severity) ?? "").split(",").filter((s): s is Severity => (SEVERITIES as string[]).includes(s));
  const f = one(raw.f);
  return { status, severity: SEVERITIES.filter((s) => severity.includes(s)), f: f && UUID.test(f) ? f : null, ...(one(raw.view) === "fix" ? { fix: true } : {}) };
}

/** The screen's URL for these params, leaving defaults out. */
export function findingsHref(orgSlug: string, p: FindingsParams): string {
  const q = new URLSearchParams();
  if (p.status !== "active") q.set("status", p.status);
  if (p.severity.length > 0) q.set("severity", p.severity.join(","));
  if (p.f) q.set("f", p.f);
  if (p.f && p.fix) q.set("view", "fix");
  const query = q.toString();
  return `/${orgSlug}/findings${query ? `?${query}` : ""}`;
}
