import { Explanation } from "@assay/ai/explanation";
import { FAILING_HEADLINES, type Severity } from "@assay/controls";
import { evidence, findings, remediations, testRuns, withTenant, type RemediationCheckResult, type RemediationStatus } from "@assay/db";
import type { ObjectStorage } from "@assay/ledger";
import { diffLines, splitDiff, type SplitRow } from "@assay/remediation/diff";
import { and, desc, eq, gt, inArray, lt, ne, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { CATALOGUE, SEVERITY_RANK } from "./catalogue";

export const FINDING_STATUSES = ["open", "fix_proposed", "resolved", "accepted_risk"] as const;
export type FindingStatus = (typeof FINDING_STATUSES)[number];
export const SEVERITIES = ["critical", "high", "medium", "low"] as const;

export type FindingRow = {
  id: string;
  testId: string;
  title: string;
  /** The explainer's headline, or what the failing test means until it has one. */
  headline: string;
  resourceRef: string;
  severity: Severity;
  status: FindingStatus;
  firstSeenAt: string;
  explained: boolean;
  /** The explainer's reason it matters and rough effort; null until it has run. */
  why: string | null;
  effort: Explanation["effort"] | null;
  /** The remediation agent can draft a change for this test. */
  fixable: boolean;
};

/** "active" is open plus fix proposed: what still needs someone. */
export const FindingFilters = z.object({
  status: z.enum(["active", "all", ...FINDING_STATUSES]).default("active"),
  severity: z.array(z.enum(SEVERITIES)).default([]),
  test: z.string().max(20).optional(),
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});
export type FindingFilters = z.input<typeof FindingFilters>;

const Cursor = z.object({ r: z.number().int().min(0).max(3), id: z.uuid() });
const encodeCursor = (c: z.infer<typeof Cursor>) => Buffer.from(JSON.stringify(c)).toString("base64url");
function decodeCursor(raw: string): z.infer<typeof Cursor> | null {
  try {
    return Cursor.parse(JSON.parse(Buffer.from(raw, "base64url").toString("utf8")));
  } catch {
    return null;
  }
}

export const severityRank = sql<number>`case ${findings.severity} when 'critical' then 0 when 'high' then 1 when 'medium' then 2 else 3 end`;

type FindingRecord = typeof findings.$inferSelect;
export function toRow(f: FindingRecord): FindingRow {
  const title = CATALOGUE.get(f.testId)?.title ?? f.testId;
  const explanation = Explanation.safeParse(f.explanation);
  return {
    id: f.id,
    testId: f.testId,
    title,
    headline: explanation.success ? explanation.data.headline : (FAILING_HEADLINES[f.testId] ?? title),
    resourceRef: f.resourceRef,
    severity: f.severity,
    status: f.status,
    firstSeenAt: f.createdAt.toISOString(),
    explained: explanation.success,
    why: explanation.success ? explanation.data.why_it_matters : null,
    effort: explanation.success ? explanation.data.effort : null,
    fixable: CATALOGUE.get(f.testId)?.fixable ?? false,
  };
}

/** Most severe first, newest first within a severity; paged with an opaque cursor (rank + UUIDv7). */
export async function listFindings(orgId: string, filters: FindingFilters = {}): Promise<{ findings: FindingRow[]; nextCursor: string | null }> {
  const f = FindingFilters.parse(filters);
  const where: SQL[] = [];
  if (f.status === "active") where.push(inArray(findings.status, ["open", "fix_proposed"]));
  else if (f.status !== "all") where.push(eq(findings.status, f.status));
  if (f.severity.length > 0) where.push(inArray(findings.severity, f.severity));
  if (f.test) where.push(eq(findings.testId, f.test));
  const cursor = f.cursor ? decodeCursor(f.cursor) : null;
  if (cursor) {
    const after = or(gt(severityRank, cursor.r), and(eq(severityRank, cursor.r), lt(findings.id, cursor.id)));
    if (after) where.push(after);
  }

  const rows = await withTenant(orgId, (tx) =>
    tx
      .select()
      .from(findings)
      .where(and(...where))
      .orderBy(severityRank, desc(findings.id))
      .limit(f.limit + 1),
  );
  const page = rows.slice(0, f.limit);
  const last = page.at(-1);
  return {
    findings: page.map(toRow),
    nextCursor: rows.length > f.limit && last ? encodeCursor({ r: SEVERITY_RANK[last.severity], id: last.id }) : null,
  };
}

export type EvidenceRef = { id: string; seq: string; hash: string; recordedAt: string; run: "first" | "latest" | "resolved" };
export type RunRef = { id: string; status: "pass" | "fail" | "error" | "not_applicable"; finishedAt: string };
export type Observed = { status: "ok"; values: Record<string, unknown> } | { status: "unavailable"; reason: string };

export type FixFile = { path: string; created: boolean; added: number; removed: number; rows: SplitRow[] };
/** The finding's latest fix that wasn't discarded, with what the reviewer needs to decide. */
export type FixDetail = {
  id: string;
  status: Exclude<RemediationStatus, "rejected">;
  /** Why a person is needed (needs_human), or why drafting stopped. */
  reason: string | null;
  risk: "low" | "medium" | "high" | null;
  repository: string | null;
  baseBranch: string | null;
  prTitle: string | null;
  prBody: string | null;
  prUrl: string | null;
  checks: RemediationCheckResult[];
  files: FixFile[];
};

function toFixDetail(fix: typeof remediations.$inferSelect): FixDetail {
  return {
    id: fix.id,
    status: fix.status === "rejected" ? "requested" : fix.status,
    reason: fix.reason,
    risk: fix.risk,
    repository: fix.repository,
    baseBranch: fix.baseBranch,
    prTitle: fix.prTitle,
    prBody: fix.prBody,
    prUrl: fix.prUrl,
    checks: fix.checks ?? [],
    files: (fix.changes ?? []).map((c) => {
      const lines = diffLines(c.before, c.after);
      return { path: c.path, created: c.created, added: lines.filter((l) => l.kind === "add").length, removed: lines.filter((l) => l.kind === "del").length, rows: splitDiff(c.before, c.after) };
    }),
  };
}

export type FindingDetail = FindingRow & {
  criteria: string[];
  /** The latest fix that wasn't discarded, if any. */
  fix: FixDetail | null;
  explanation: Explanation | null;
  explainedAt: string | null;
  observed: Observed;
  evidence: EvidenceRef[];
  /** The test's recent runs on this integration, newest first. */
  history: RunRef[];
};

const EvidencePayload = z.object({ results: z.array(z.object({ resourceRef: z.string(), observed: z.record(z.string(), z.unknown()) })) });

async function readObserved(storage: ObjectStorage | null, payloadKey: string | undefined, resourceRef: string): Promise<Observed> {
  if (!storage) return { status: "unavailable", reason: "The evidence store isn't configured on this server." };
  if (!payloadKey) return { status: "unavailable", reason: "This run has no evidence record." };
  const bytes = await storage.get(payloadKey);
  if (!bytes) return { status: "unavailable", reason: "The evidence object is missing from the store." };
  const payload = EvidencePayload.safeParse(JSON.parse(Buffer.from(bytes).toString("utf8")));
  const result = payload.success ? payload.data.results.find((r) => r.resourceRef === resourceRef) : undefined;
  return result ? { status: "ok", values: result.observed } : { status: "unavailable", reason: "The evidence has no result for this resource." };
}

/** One finding with what the drawer shows: explanation, observed values, evidence and history. */
export async function getFinding(orgId: string, findingId: string, storage: ObjectStorage | null): Promise<FindingDetail | null> {
  const loaded = await withTenant(orgId, async (tx) => {
    const [finding] = await tx.select().from(findings).where(eq(findings.id, findingId));
    if (!finding) return null;
    const runIds = [finding.firstSeenRun, finding.lastSeenRun, finding.resolvedByRun].filter((id): id is string => id !== null);
    const records = await tx.select().from(evidence).where(inArray(evidence.testRunId, runIds));
    const [latest] = await tx.select({ integrationId: testRuns.integrationId }).from(testRuns).where(eq(testRuns.id, finding.lastSeenRun));
    const history = latest
      ? await tx
          .select({ id: testRuns.id, status: testRuns.status, finishedAt: testRuns.finishedAt })
          .from(testRuns)
          .where(and(eq(testRuns.integrationId, latest.integrationId), eq(testRuns.testId, finding.testId)))
          .orderBy(desc(testRuns.finishedAt))
          .limit(10)
      : [];
    const [fix] = await tx
      .select()
      .from(remediations)
      .where(and(eq(remediations.findingId, finding.id), ne(remediations.status, "rejected")))
      .orderBy(desc(remediations.createdAt))
      .limit(1);
    return { finding, records, history, fix };
  });
  if (!loaded) return null;
  const { finding, records, history, fix } = loaded;

  const byRun = new Map(records.map((r) => [r.testRunId, r]));
  const evidenceRefs: EvidenceRef[] = [];
  const add = (runId: string | null, run: EvidenceRef["run"]) => {
    const r = runId ? byRun.get(runId) : undefined;
    if (r && !evidenceRefs.some((e) => e.id === r.id)) {
      evidenceRefs.push({ id: r.id, seq: r.seq.toString(), hash: Buffer.from(r.hash).toString("hex"), recordedAt: r.recordedAt.toISOString(), run });
    }
  };
  add(finding.lastSeenRun, "latest");
  add(finding.resolvedByRun, "resolved");
  add(finding.firstSeenRun, "first");

  const meta = CATALOGUE.get(finding.testId);
  const explanation = Explanation.safeParse(finding.explanation);
  return {
    ...toRow(finding),
    criteria: meta?.criteria ?? [],
    fix: fix ? toFixDetail(fix) : null,
    explanation: explanation.success ? explanation.data : null,
    explainedAt: finding.explainedAt?.toISOString() ?? null,
    observed: await readObserved(storage, byRun.get(finding.lastSeenRun)?.payloadKey, finding.resourceRef),
    evidence: evidenceRefs,
    history: history.map((h) => ({ id: h.id, status: h.status, finishedAt: h.finishedAt.toISOString() })),
  };
}
