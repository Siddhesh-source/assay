import { withTenant } from "@assay/db";
import { sql } from "drizzle-orm";
import { CATALOGUE } from "./catalogue";
import { CRITERIA } from "./evidence";

type RunStatus = "pass" | "fail" | "error" | "not_applicable";
/** A test's standing across integrations: its worst latest result, or "not_run". */
export type TestStanding = RunStatus | "not_run";
export type ControlTest = { id: string; title: string; status: TestStanding; lastRunAt: string | null };
export type ControlRow = { criterion: string; status: "passing" | "failing" | "no_evidence"; tests: ControlTest[] };

// Worst first: one failing integration makes the test fail.
const ORDER: readonly RunStatus[] = ["fail", "error", "pass", "not_applicable"];

/**
 * The auditor portal's controls list: each SOC 2 criterion, the tests mapped to it and each
 * test's latest result across active integrations. A criterion passes only if every test that ran
 * (and applies) passed.
 */
export async function getControlMatrix(orgId: string): Promise<ControlRow[]> {
  const latest = await withTenant(orgId, (tx) =>
    tx.execute<{ test_id: string; status: RunStatus; finished_at: Date | string }>(sql`
      select distinct on (r.integration_id, r.test_id) r.test_id, r.status, r.finished_at
      from test_runs r join integrations i on i.id = r.integration_id
      where i.status <> 'revoked'
      order by r.integration_id, r.test_id, r.finished_at desc`),
  );
  const standing = new Map<string, { status: RunStatus; lastRunAt: string }>();
  for (const r of latest.rows) {
    const at = new Date(r.finished_at).toISOString();
    const prev = standing.get(r.test_id);
    if (!prev) standing.set(r.test_id, { status: r.status, lastRunAt: at });
    else standing.set(r.test_id, { status: ORDER.indexOf(r.status) < ORDER.indexOf(prev.status) ? r.status : prev.status, lastRunAt: at > prev.lastRunAt ? at : prev.lastRunAt });
  }

  return CRITERIA.map((criterion) => {
    const tests: ControlTest[] = [...CATALOGUE.values()]
      .filter((t) => t.criteria.includes(criterion))
      .sort((a, b) => a.id.localeCompare(b.id, "en", { numeric: true }))
      .map((t) => ({ id: t.id, title: t.title, status: standing.get(t.id)?.status ?? "not_run", lastRunAt: standing.get(t.id)?.lastRunAt ?? null }));
    const counted = tests.filter((t) => t.status !== "not_run" && t.status !== "not_applicable");
    const status = counted.length === 0 ? "no_evidence" : counted.every((t) => t.status === "pass") ? "passing" : "failing";
    return { criterion, status, tests };
  });
}
