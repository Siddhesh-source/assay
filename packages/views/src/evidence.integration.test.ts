import { chainHeads, closeTenantPool, integrations, newId, orgs, testRuns, withTenant } from "@assay/db";
import { startTestDatabase, type TestDatabase } from "@assay/db/testing";
import { appendEvidence, createMemoryStorage } from "@assay/ledger";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getControlMatrix } from "./controls";
import { CATALOGUE } from "./catalogue";
import { CRITERIA, EvidenceFilters, exportEvidence, getEvidencePayload, listChainHeads, listEvidence } from "./evidence";

let testDb: TestDatabase;
const storage = createMemoryStorage();
const at = (day: number, hour = 9) => new Date(Date.UTC(2026, 11, day, hour));

beforeAll(async () => {
  testDb = await startTestDatabase();
  process.env.DATABASE_URL = testDb.appUrl;
});
afterAll(async () => {
  await closeTenantPool();
  await testDb?.stop();
});

/** An org whose chain holds `runs` records, in order, as test.run writes them. */
async function chain(runs: { testId: string; status: "pass" | "fail"; at: Date }[]) {
  const orgId = newId();
  const integrationId = newId();
  await testDb.db.insert(orgs).values({ id: orgId, name: "Org", slug: `org-${orgId.slice(-12)}` });
  await withTenant(orgId, (tx) => tx.insert(integrations).values({ id: integrationId, orgId, kind: "aws", externalRef: newId(), status: "active" }));
  const ids: string[] = [];
  for (const r of runs) {
    await withTenant(orgId, async (tx) => {
      const runId = newId();
      await tx.insert(testRuns).values({ id: runId, orgId, integrationId, testId: r.testId, testVersion: 1, status: r.status, startedAt: r.at, finishedAt: r.at, summary: {} });
      await appendEvidence(tx, { orgId, testRunId: runId, recordedAt: r.at, payload: { test: r.testId, status: r.status, results: [] } }, storage);
    });
  }
  return { orgId, ids };
}

describe("evidence explorer", () => {
  it("lists records newest first with test, status and both hashes, and pages without gaps", async () => {
    const { orgId } = await chain([
      { testId: "AWS-01", status: "fail", at: at(10) },
      { testId: "AWS-05", status: "pass", at: at(11) },
      { testId: "GH-01", status: "pass", at: at(12) },
      { testId: "AWS-05", status: "fail", at: at(13) },
      { testId: "GW-01", status: "pass", at: at(14) },
    ]);
    const first = await listEvidence(orgId, {}, 2);
    expect(first.records.map((r) => r.seq)).toEqual(["5", "4"]);
    expect(first.records[1]).toMatchObject({ testId: "AWS-05", status: "fail", testTitle: expect.any(String), criteria: expect.arrayContaining([expect.stringMatching(/^CC/)]) });
    expect(first.records[1]?.prevHash).toBe(first.records[0] ? (await listEvidence(orgId, { before: "4" }, 1)).records[0]?.hash : "");
    const seen = [...first.records];
    let next = first.next;
    while (next) {
      const page = await listEvidence(orgId, { before: next }, 2);
      seen.push(...page.records);
      next = page.next;
    }
    expect(seen.map((r) => r.seq)).toEqual(["5", "4", "3", "2", "1"]);
  });

  it("filters by test, by criterion and by an inclusive UTC date range", async () => {
    const { orgId } = await chain([
      { testId: "AWS-01", status: "fail", at: at(10, 23) },
      { testId: "AWS-05", status: "pass", at: at(11) },
      { testId: "GH-01", status: "pass", at: at(12, 0) },
    ]);
    expect((await listEvidence(orgId, { test: "AWS-05" })).records.map((r) => r.seq)).toEqual(["2"]);
    const gh01 = CATALOGUE.get("GH-01");
    const criterion = gh01?.criteria[0] ?? "";
    expect((await listEvidence(orgId, { criterion })).records.every((r) => r.criteria.includes(criterion))).toBe(true);
    expect((await listEvidence(orgId, { from: "2026-12-11", to: "2026-12-12" })).records.map((r) => r.seq)).toEqual(["3", "2"]);
    expect((await listEvidence(orgId, { criterion: "CC9.9" })).records).toEqual([]);
    expect(CRITERIA).toContain(criterion);
    expect(EvidenceFilters.safeParse({ from: "2026-12-12", to: "2026-12-11" }).success).toBe(false);
  });

  it("exports a range oldest first", async () => {
    const { orgId } = await chain([
      { testId: "AWS-01", status: "fail", at: at(10) },
      { testId: "AWS-05", status: "pass", at: at(11) },
      { testId: "GH-01", status: "pass", at: at(12) },
    ]);
    expect(await exportEvidence(orgId, { from: "2026-12-11", to: "2026-12-12" })).toMatchObject({ truncated: false, records: [{ seq: "2" }, { seq: "3" }] });
  });

  it("returns a payload only when it matches its recorded hash, and nothing from another org", async () => {
    const { orgId } = await chain([{ testId: "AWS-05", status: "pass", at: at(10) }]);
    const [record] = (await listEvidence(orgId, {})).records;
    const id = record?.id ?? "";
    expect(await getEvidencePayload(orgId, id, storage)).toMatchObject({ record: { seq: "1" }, payload: { status: "ok", json: { test: "AWS-05", status: "pass", results: [] } } });
    expect((await getEvidencePayload(orgId, id, null))?.payload).toEqual({ status: "unavailable", reason: "The evidence store isn't configured on this server." });

    const tampered = createMemoryStorage();
    for (const [k, v] of storage.objects) tampered.objects.set(k, k.includes(orgId) ? Buffer.from('{"test":"AWS-05","status":"fail"}') : v);
    expect((await getEvidencePayload(orgId, id, tampered))?.payload).toMatchObject({ status: "unavailable", reason: expect.stringContaining("doesn't match its recorded hash") });
    expect((await getEvidencePayload(orgId, id, createMemoryStorage()))?.payload).toMatchObject({ reason: expect.stringContaining("missing") });

    const other = await chain([]);
    expect(await getEvidencePayload(other.orgId, id, storage)).toBeNull();
  });

  it("lists published chain heads newest first, within a range", async () => {
    const { orgId } = await chain([
      { testId: "AWS-01", status: "fail", at: at(10) },
      { testId: "AWS-05", status: "pass", at: at(11) },
    ]);
    const records = (await listEvidence(orgId, {})).records;
    await withTenant(orgId, (tx) =>
      tx.insert(chainHeads).values(records.map((r, i) => ({ id: newId(), orgId, date: `2026-12-1${1 - i}`, seq: BigInt(r.seq), hash: Buffer.from(r.hash, "hex") }))),
    );
    expect((await listChainHeads(orgId)).map((h) => `${h.date}:${h.seq}`)).toEqual(["2026-12-11:2", "2026-12-10:1"]);
    expect((await listChainHeads(orgId, { from: "2026-12-11" })).map((h) => h.date)).toEqual(["2026-12-11"]);
  });
});

describe("getControlMatrix", () => {
  it("maps every criterion to its tests and each test's latest result", async () => {
    const { orgId } = await chain([
      { testId: "AWS-05", status: "fail", at: at(10) },
      { testId: "AWS-05", status: "pass", at: at(11) },
      { testId: "GH-01", status: "fail", at: at(11) },
    ]);
    const matrix = await getControlMatrix(orgId);
    expect(matrix.map((c) => c.criterion)).toEqual(CRITERIA);
    const tests = matrix.flatMap((c) => c.tests);
    expect(tests.find((t) => t.id === "AWS-05")).toMatchObject({ status: "pass", lastRunAt: at(11).toISOString() });
    expect(tests.find((t) => t.id === "GH-01")?.status).toBe("fail");
    for (const c of matrix) {
      const ran = c.tests.filter((t) => t.status === "pass" || t.status === "fail" || t.status === "error");
      expect(c.status).toBe(ran.length === 0 ? "no_evidence" : ran.every((t) => t.status === "pass") ? "passing" : "failing");
    }
    const gh01 = CATALOGUE.get("GH-01")?.criteria[0] ?? "";
    expect(matrix.find((c) => c.criterion === gh01)?.status).toBe("failing");
    expect((await getControlMatrix((await chain([])).orgId)).every((c) => c.status === "no_evidence")).toBe(true);
  });
});
