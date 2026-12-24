import { findings, integrations, withTenant } from "@assay/db";
import { and, asc, count, inArray, ne, sql } from "drizzle-orm";
import { CATALOGUE, FAMILIES, familiesOf, SEVERITY_RANK, type FamilyId } from "./catalogue";
import { severityRank, toRow, type FindingRow } from "./findings";

export const TREND_DAYS = 14;

export type FamilySummary = {
  id: FamilyId;
  name: string;
  passing: number;
  /** Tests with a pass or fail result; not-applicable ones don't count. */
  total: number;
};

/** One check's standing: its worst latest result, and how many connected systems it fails on. */
export type CheckLine = { id: string; title: string; status: "pass" | "fail" | "error"; failing: number; total: number };
export type TrendDay = { day: string; passing: number; total: number };

export type Readiness = {
  /** Active integrations (not revoked). */
  integrations: number;
  lastRunAt: string | null;
  controls: { passing: number; total: number };
  /** Open or fix-proposed findings of critical or high severity. */
  urgentOpen: number;
  /** All open or fix-proposed findings. */
  openFindings: number;
  /** Consecutive UTC days, up to today (or yesterday before today's first run), with evidence recorded. */
  evidenceDays: number;
  families: FamilySummary[];
  /** Every check with a result, the ones needing work first, worst severity first. */
  checks: CheckLine[];
  /** Checks passing at the end of each day, oldest first; a total of 0 means nothing had run yet. */
  trend: TrendDay[];
  /** What to do next: most severe, then a fix waiting for approval, then open longest. */
  pinned: FindingRow | null;
};

type Status = "pass" | "fail" | "error" | "not_applicable";
const day = (d: Date) => d.toISOString().slice(0, 10);

function share(statuses: Status[]): { passing: number; total: number } {
  const counted = statuses.filter((s) => s !== "not_applicable");
  return { passing: counted.filter((s) => s === "pass").length, total: counted.length };
}

/** Latest results grouped by check. */
export function checkLines(latest: { test_id: string; status: Status }[]): CheckLine[] {
  const byTest = new Map<string, Status[]>();
  for (const r of latest) if (r.status !== "not_applicable") byTest.set(r.test_id, [...(byTest.get(r.test_id) ?? []), r.status]);
  const lines = [...byTest].flatMap(([id, statuses]) => {
    const meta = CATALOGUE.get(id);
    if (!meta) return [];
    const status = statuses.includes("fail") ? "fail" : statuses.includes("error") ? "error" : "pass";
    return [{ severity: SEVERITY_RANK[meta.severity], line: { id, title: meta.title, status, failing: statuses.filter((s) => s !== "pass").length, total: statuses.length } satisfies CheckLine }];
  });
  const order = { fail: 0, error: 1, pass: 2 } as const;
  return lines.sort((a, b) => order[a.line.status] - order[b.line.status] || a.severity - b.severity || a.line.id.localeCompare(b.line.id, "en", { numeric: true })).map((l) => l.line);
}

/** Days in a row ending at today (or at yesterday, if today has nothing yet). */
export function evidenceStreak(days: string[], now: Date): number {
  const have = new Set(days);
  const cursor = new Date(`${day(now)}T00:00:00Z`);
  if (!have.has(day(cursor))) cursor.setUTCDate(cursor.getUTCDate() - 1);
  let streak = 0;
  while (have.has(day(cursor))) {
    streak++;
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }
  return streak;
}

/** The overview's numbers (TDD "Key screens"). Runs from revoked integrations don't count. */
export async function getReadiness(orgId: string, now: Date = new Date()): Promise<Readiness> {
  const today = day(now);
  return withTenant(orgId, async (tx) => {
    const [active] = await tx.select({ n: count() }).from(integrations).where(ne(integrations.status, "revoked"));

    // Each (integration, test)'s latest run.
    const latest = await tx.execute<{ test_id: string; status: Status; finished_at: Date }>(sql`
      select distinct on (r.integration_id, r.test_id) r.test_id, r.status, r.finished_at
      from test_runs r join integrations i on i.id = r.integration_id
      where i.status <> 'revoked'
      order by r.integration_id, r.test_id, r.finished_at desc`);

    // For each of the last 14 days, each (integration, test)'s latest run by the end of that day.
    const daily = await tx.execute<{ d: string; test_id: string; status: Status }>(sql`
      with days as (
        select generate_series(${today}::date - ${TREND_DAYS - 1}::int, ${today}::date, interval '1 day')::date as d
      ), keys as (
        select distinct r.integration_id, r.test_id
        from test_runs r join integrations i on i.id = r.integration_id
        where i.status <> 'revoked'
      )
      select to_char(days.d, 'YYYY-MM-DD') as d, keys.test_id, last.status
      from days cross join keys
      cross join lateral (
        select t.status from test_runs t
        where t.integration_id = keys.integration_id and t.test_id = keys.test_id
          and t.finished_at < days.d + 1
        order by t.finished_at desc limit 1
      ) last`);

    const evidenceDays = await tx.execute<{ d: string }>(sql`
      select distinct to_char(recorded_at at time zone 'UTC', 'YYYY-MM-DD') as d
      from evidence where recorded_at > ${now.toISOString()}::timestamptz - interval '400 days'`);

    const [urgent] = await tx
      .select({ n: count() })
      .from(findings)
      .where(and(inArray(findings.status, ["open", "fix_proposed"]), inArray(findings.severity, ["critical", "high"])));
    const [open] = await tx.select({ n: count() }).from(findings).where(inArray(findings.status, ["open", "fix_proposed"]));

    const [mostUrgent] = await tx
      .select()
      .from(findings)
      .where(inArray(findings.status, ["open", "fix_proposed"]))
      .orderBy(severityRank, sql`(${findings.status} = 'fix_proposed') desc`, asc(findings.createdAt))
      .limit(1);

    const known = latest.rows.filter((r) => CATALOGUE.has(r.test_id));
    const dates = Array.from({ length: TREND_DAYS }, (_, i) => {
      const d = new Date(`${today}T00:00:00Z`);
      d.setUTCDate(d.getUTCDate() - (TREND_DAYS - 1 - i));
      return day(d);
    });

    const families: FamilySummary[] = FAMILIES.map((family) => {
      const inFamily = (testId: string) => familiesOf(testId).includes(family.id);
      return { id: family.id, name: family.name, ...share(known.filter((r) => inFamily(r.test_id)).map((r) => r.status)) };
    });

    return {
      integrations: active?.n ?? 0,
      lastRunAt: known.reduce<Date | null>((max, r) => (max && max > r.finished_at ? max : new Date(r.finished_at)), null)?.toISOString() ?? null,
      controls: share(known.map((r) => r.status)),
      urgentOpen: urgent?.n ?? 0,
      openFindings: open?.n ?? 0,
      evidenceDays: evidenceStreak(evidenceDays.rows.map((r) => r.d), now),
      families,
      checks: checkLines(known),
      trend: dates.map((d) => ({ day: d, ...share(daily.rows.filter((r) => r.d === d && CATALOGUE.has(r.test_id)).map((r) => r.status)) })),
      pinned: mostUrgent ? toRow(mostUrgent) : null,
    };
  });
}
