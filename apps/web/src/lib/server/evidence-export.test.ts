// @vitest-environment node
import type { EvidenceRecord } from "@assay/views";
import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { evidenceCsv, evidencePdf } from "./evidence-export";

const record = (seq: number, over: Partial<EvidenceRecord> = {}): EvidenceRecord => ({
  id: `id-${seq}`,
  seq: String(seq),
  recordedAt: "2026-12-17T10:00:00.000Z",
  testId: "AWS-05",
  testTitle: "S3 buckets block public access",
  criteria: ["CC6.1", "CC6.6"],
  status: "pass",
  hash: "ab".repeat(32),
  prevHash: "cd".repeat(32),
  ...over,
});

describe("evidenceCsv", () => {
  it("writes a header and one row per record, with a BOM and CRLF", () => {
    const csv = evidenceCsv([record(1), record(2, { status: "fail" })]);
    expect(csv.startsWith("\uFEFFseq,recorded_at,test_id,test_title,criteria,result,hash,prev_hash\r\n")).toBe(true);
    const lines = csv.slice(1).trimEnd().split("\r\n");
    expect(lines).toHaveLength(3);
    expect(lines[2]).toBe(`2,2026-12-17T10:00:00.000Z,AWS-05,S3 buckets block public access,CC6.1 CC6.6,fail,${"ab".repeat(32)},${"cd".repeat(32)}`);
  });

  it("quotes commas and quotes, and never lets a cell run as a formula", () => {
    const csv = evidenceCsv([record(1, { testTitle: 'Keys "rotated", yearly' }), record(2, { testTitle: "=HYPERLINK(\"x\")" })]);
    expect(csv).toContain('"Keys ""rotated"", yearly"');
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`);
  });
});

describe("evidencePdf", () => {
  const base = { orgName: "Acme → Ltd", from: "2026-12-01", to: "2026-12-17", heads: [{ date: "2026-12-16", seq: "120", hash: "ef".repeat(32) }], generatedBy: "auditor@example.com", generatedAt: new Date("2026-12-17T12:00:00Z") };

  it("makes a readable pdf that pages long ranges, even with text the fonts can't encode", async () => {
    const bytes = await evidencePdf({ ...base, records: Array.from({ length: 150 }, (_, i) => record(i + 1)) });
    expect(Buffer.from(bytes.slice(0, 5)).toString()).toBe("%PDF-");
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBeGreaterThanOrEqual(3);
    expect(doc.getTitle()).toBe("Evidence 2026-12-01 to 2026-12-17: Acme ? Ltd");
  });

  it("still makes a one-page pdf for an empty range", async () => {
    const doc = await PDFDocument.load(await evidencePdf({ ...base, heads: [], records: [] }));
    expect(doc.getPageCount()).toBe(1);
  });
});
