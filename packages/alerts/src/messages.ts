/** Slack's own escaping: with these three, customer text can't become a link, a mention or @channel. */
const esc = (s: string) => s.replace(/\s+/g, " ").trim().replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const link = (url: string | null, label: string) => (url ? `<${url}|${esc(label)}>` : esc(label));
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Lines per section: an alert is a nudge to open Assay, not the list itself. */
const MAX_LINES = 10;

export type AlertFinding = { id: string; testId: string; title: string; resourceRef: string; severity: "critical" | "high" | "medium" | "low"; status: "open" | "fix_proposed" | "resolved" | "accepted_risk" };
/** `base` is the org's address in Assay, or null when the worker doesn't know its public URL. */
type Base = string | null;

const RANK = { critical: 0, high: 1, medium: 2, low: 3 } as const;
const bySeverity = (a: AlertFinding, b: AlertFinding) => RANK[a.severity] - RANK[b.severity] || a.testId.localeCompare(b.testId);
const line = (base: Base, f: AlertFinding) => `• *${f.severity}* ${link(base && `${base}/findings?f=${f.id}`, `${f.testId} ${f.title}`)}: \`${esc(f.resourceRef).replaceAll("`", "'")}\``;

function list(base: Base, findings: AlertFinding[]): string[] {
  const more = findings.length - MAX_LINES;
  return [...[...findings].sort(bySeverity).slice(0, MAX_LINES).map((f) => line(base, f)), ...(more > 0 ? [link(base && `${base}/findings`, `and ${more} more`)] : [])];
}

/** Null when nothing in the change is worth a message (a finding whose risk was accepted meanwhile). */
export function driftMessage(base: Base, findings: AlertFinding[]): string | null {
  const open = findings.filter((f) => f.status === "open" || f.status === "fix_proposed");
  const resolved = findings.filter((f) => f.status === "resolved");
  const parts = [
    ...(open.length ? [`*${plural(open.length, "check")} started failing*`, ...list(base, open)] : []),
    ...(resolved.length ? [`*${plural(resolved.length, "finding")} resolved*`, ...list(base, resolved)] : []),
  ];
  return parts.length ? parts.join("\n") : null;
}

/** Monday's summary, with the policy nudge. Counts people, never names them in a shared channel. */
export function digestMessage(base: Base, orgName: string, input: { open: AlertFinding[]; policiesPending: number }): string {
  const { open, policiesPending } = input;
  return [
    `*Your week in Assay: ${esc(orgName)}*`,
    ...(open.length ? [`${plural(open.length, "open finding")}:`, ...list(base, open)] : ["No open findings."]),
    ...(policiesPending ? [`${plural(policiesPending, "person hasn't", "people haven't")} accepted every current policy yet. ${link(base && `${base}/policies`, "Read and accept them")}.`] : []),
  ].join("\n");
}

export const connectedMessage = (base: Base, orgName: string): string => `Assay is connected for ${link(base, orgName)}. Drift alerts, the Monday digest and daily evidence chain heads arrive here.`;

/** Outside Assay on purpose: a hash posted here can't be rewritten along with the database. */
export const chainHeadMessage = (head: { date: string; seq: string; hash: string }): string => `Evidence chain head for ${head.date}: record ${head.seq}, \`${head.hash}\``;

/** The buyer's address and message stay in Assay. */
export const reportRequestMessage = (base: Base, request: { name: string; company: string }): string =>
  `*${esc(request.name)}* from *${esc(request.company)}* asked for your SOC 2 report. ${link(base && `${base}/settings/trust`, "See the request")}.`;
