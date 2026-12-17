import { chainHeads, evidence, testRuns, withTenant } from "@assay/db";
import { sha256, type ObjectStorage } from "@assay/ledger";
import { and, desc, eq, gte, inArray, lt, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { CATALOGUE } from "./catalogue";

// The evidence explorer and auditor portal (docs/tdd.md T12). Reads only, always through withTenant.

/** Every criterion a test maps to (CC6.1, CC7.2, ...), in order: the explorer's control filter. */
export const CRITERIA: readonly string[] = [...new Set([...CATALOGUE.values()].flatMap((t) => t.criteria))].sort((a, b) => a.localeCompare(b, "en", { numeric: true }));

const day = z.iso.date();
export const EvidenceFilters = z
  .object({
    criterion: z.string().regex(/^CC\d+\.\d+$/).optional(),
    test: z.string().regex(/^[A-Z]{2,3}-\d{2}$/).optional(),
    /** Inclusive UTC dates. */
    from: day.optional(),
    to: day.optional(),
    /** Cursor: records with a lower seq than this. */
    before: z.string().regex(/^\d{1,19}$/).optional(),
  })
  .refine((f) => !f.from || !f.to || f.from <= f.to, { message: "The start date is after the end date.", path: ["from"] });
export type EvidenceFilters = z.infer<typeof EvidenceFilters>;

export type EvidenceRecord = {
  id: string;
  seq: string;
  recordedAt: string;
  testId: string;
  testTitle: string;
  criteria: string[];
  status: "pass" | "fail" | "error" | "not_applicable";
  hash: string;
  prevHash: string;
};
export type EvidencePage = { records: EvidenceRecord[]; next: string | null };
export type ChainHeadRow = { date: string; seq: string; hash: string };

const hex = (b: Buffer) => Buffer.from(b).toString("hex");
const startOf = (d: string) => new Date(`${d}T00:00:00.000Z`);
const dayAfter = (d: string) => new Date(startOf(d).getTime() + 86_400_000);

function conditions(orgId: string, f: EvidenceFilters): SQL[] | null {
  const where: SQL[] = [eq(evidence.orgId, orgId)];
  const tests = f.criterion ? [...CATALOGUE.values()].filter((t) => t.criteria.includes(f.criterion ?? "")).map((t) => t.id) : null;
  if (tests && tests.length === 0) return null;
  if (tests) where.push(inArray(testRuns.testId, tests));
  if (f.test) where.push(eq(testRuns.testId, f.test));
  if (f.from) where.push(gte(evidence.recordedAt, startOf(f.from)));
  if (f.to) where.push(lt(evidence.recordedAt, dayAfter(f.to)));
  if (f.before) where.push(lt(evidence.seq, BigInt(f.before)));
  return where;
}

type Row = { id: string; seq: bigint; recordedAt: Date; testId: string; status: EvidenceRecord["status"]; hash: Buffer; prevHash: Buffer };
const columns = { id: evidence.id, seq: evidence.seq, recordedAt: evidence.recordedAt, testId: testRuns.testId, status: testRuns.status, hash: evidence.hash, prevHash: evidence.prevHash };

function toRecord(r: Row): EvidenceRecord {
  const meta = CATALOGUE.get(r.testId);
  return { id: r.id, seq: r.seq.toString(), recordedAt: r.recordedAt.toISOString(), testId: r.testId, testTitle: meta?.title ?? r.testId, criteria: meta?.criteria ?? [], status: r.status, hash: hex(r.hash), prevHash: hex(r.prevHash) };
}

/** Ledger records, newest first, filtered and paged by seq (no gaps or repeats while appends happen). */
export async function listEvidence(orgId: string, filters: EvidenceFilters, limit = 50): Promise<EvidencePage> {
  const where = conditions(orgId, filters);
  if (!where) return { records: [], next: null };
  const rows = await withTenant(orgId, (tx) =>
    tx
      .select(columns)
      .from(evidence)
      .innerJoin(testRuns, eq(testRuns.id, evidence.testRunId))
      .where(and(...where))
      .orderBy(desc(evidence.seq))
      .limit(limit + 1),
  );
  const page = rows.slice(0, limit).map(toRecord);
  return { records: page, next: rows.length > limit ? (page.at(-1)?.seq ?? null) : null };
}

/** Every record in a date range, oldest first, for export. Capped so one request stays bounded. */
export const MAX_EXPORT_RECORDS = 10_000;
export async function exportEvidence(orgId: string, range: { from: string; to: string }): Promise<{ records: EvidenceRecord[]; truncated: boolean }> {
  const where = conditions(orgId, range) ?? [];
  const rows = await withTenant(orgId, (tx) =>
    tx
      .select(columns)
      .from(evidence)
      .innerJoin(testRuns, eq(testRuns.id, evidence.testRunId))
      .where(and(...where))
      .orderBy(evidence.seq)
      .limit(MAX_EXPORT_RECORDS + 1),
  );
  return { records: rows.slice(0, MAX_EXPORT_RECORDS).map(toRecord), truncated: rows.length > MAX_EXPORT_RECORDS };
}

export type EvidencePayload = { record: EvidenceRecord; payloadSha256: string; payload: { status: "ok"; json: unknown } | { status: "unavailable"; reason: string } };

/** One record and its stored payload, checked against the hash the ledger recorded for it. */
export async function getEvidencePayload(orgId: string, id: string, storage: ObjectStorage | null): Promise<EvidencePayload | null> {
  const [row] = await withTenant(orgId, (tx) =>
    tx
      .select({ ...columns, payloadKey: evidence.payloadKey, payloadSha256: evidence.payloadSha256 })
      .from(evidence)
      .innerJoin(testRuns, eq(testRuns.id, evidence.testRunId))
      .where(and(eq(evidence.orgId, orgId), eq(evidence.id, id))),
  );
  if (!row) return null;
  const base = { record: toRecord(row), payloadSha256: hex(row.payloadSha256) };
  if (!storage) return { ...base, payload: { status: "unavailable", reason: "The evidence store isn't configured on this server." } };
  const bytes = await storage.get(row.payloadKey);
  if (!bytes) return { ...base, payload: { status: "unavailable", reason: "The payload is missing from the evidence store. Run Verify to check the chain." } };
  if (!sha256(bytes).equals(Buffer.from(row.payloadSha256))) {
    return { ...base, payload: { status: "unavailable", reason: "The stored payload doesn't match its recorded hash. Run Verify to see where the chain breaks." } };
  }
  return { ...base, payload: { status: "ok", json: JSON.parse(Buffer.from(bytes).toString("utf8")) as unknown } };
}

/** Daily chain heads, newest first, optionally within a date range. */
export async function listChainHeads(orgId: string, range: { from?: string; to?: string } = {}, limit = 90): Promise<ChainHeadRow[]> {
  const where: SQL[] = [eq(chainHeads.orgId, orgId)];
  if (range.from) where.push(sql`${chainHeads.date} >= ${range.from}`);
  if (range.to) where.push(sql`${chainHeads.date} <= ${range.to}`);
  const rows = await withTenant(orgId, (tx) => tx.select().from(chainHeads).where(and(...where)).orderBy(desc(chainHeads.date)).limit(limit));
  return rows.map((r) => ({ date: r.date, seq: r.seq.toString(), hash: hex(r.hash) }));
}
