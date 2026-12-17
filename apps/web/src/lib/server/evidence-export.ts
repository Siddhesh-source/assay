import type { ChainHeadRow, EvidenceRecord } from "@assay/views";
import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from "pdf-lib";

export type ExportInput = {
  orgName: string;
  from: string;
  to: string;
  records: EvidenceRecord[];
  heads: ChainHeadRow[];
  generatedBy: string;
  generatedAt: Date;
};

const CSV_COLUMNS = ["seq", "recorded_at", "test_id", "test_title", "criteria", "result", "hash", "prev_hash"] as const;

/** One CSV cell: quoted when needed, and never read as a formula by a spreadsheet. */
function cell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

/** RFC 4180 with a BOM so spreadsheets read it as UTF-8. Oldest record first. */
export function evidenceCsv(records: EvidenceRecord[]): string {
  const rows = records.map((r) => [r.seq, r.recordedAt, r.testId, r.testTitle, r.criteria.join(" "), r.status, r.hash, r.prevHash].map(cell).join(","));
  return `\uFEFF${[CSV_COLUMNS.join(","), ...rows].join("\r\n")}\r\n`;
}

// The standard PDF fonts encode WinAnsi only: anything else becomes "?" rather than failing the export.
const printable = (text: string) => text.replace(/[^\x20-\x7E\u00A0-\u00FF\u2013\u2014\u2018\u2019\u201C\u201D\u2026]/g, "?");

const PAGE: [number, number] = [842, 595]; // A4 landscape, in points.
const MARGIN = 36;
const ROW = 11;
const INK = rgb(0.08, 0.075, 0.06);
const MUTED = rgb(0.36, 0.345, 0.31);
const COLUMNS = [
  { label: "Seq", x: MARGIN },
  { label: "Recorded (UTC)", x: 84 },
  { label: "Test", x: 186 },
  { label: "Result", x: 236 },
  { label: "Hash", x: 300 },
  { label: "Previous hash", x: 548 },
] as const;

/** A paginated, printable record of a date range: summary, chain heads, then every record. */
export async function evidencePdf(input: ExportInput): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const sans = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const mono = await doc.embedFont(StandardFonts.Courier);
  doc.setTitle(printable(`Evidence ${input.from} to ${input.to}: ${input.orgName}`));
  doc.setCreator("Assay");
  doc.setCreationDate(input.generatedAt);

  let page: PDFPage = doc.addPage(PAGE);
  let y = PAGE[1] - MARGIN;
  const text = (t: string, x: number, options: { font?: PDFFont; size?: number; color?: typeof INK } = {}) =>
    page.drawText(printable(t), { x, y, font: options.font ?? sans, size: options.size ?? 8.5, color: options.color ?? INK });
  const header = () => {
    for (const c of COLUMNS) text(c.label, c.x, { font: bold, size: 7.5, color: MUTED });
    y -= ROW + 2;
  };
  const room = (lines: number, withHeader: boolean) => {
    if (y - lines * ROW >= MARGIN + 18) return;
    page = doc.addPage(PAGE);
    y = PAGE[1] - MARGIN;
    if (withHeader) header();
  };

  text("Evidence export", MARGIN, { font: bold, size: 16 });
  y -= 22;
  const recorded = input.records.length;
  const span = recorded > 0 ? `, records #${input.records[0]?.seq} to #${input.records[recorded - 1]?.seq}` : "";
  for (const line of [
    `${input.orgName}: ${input.from} to ${input.to} (UTC, inclusive)`,
    `${recorded.toLocaleString("en-US")} records${span}`,
    `Generated ${input.generatedAt.toISOString()} by ${input.generatedBy}`,
  ]) {
    text(line, MARGIN, { size: 9.5 });
    y -= 13;
  }
  y -= 4;
  for (const line of [
    "Each record's hash covers the hash of the record before it, so the rows below must link: every previous hash equals the hash one row up.",
    "Payloads are kept unchanged in the evidence store; open any record in the auditor portal to see its payload, and use Verify to re-check the whole chain.",
  ]) {
    text(line, MARGIN, { color: MUTED });
    y -= 12;
  }

  y -= 8;
  text("Chain heads published in this range", MARGIN, { font: bold, size: 10 });
  y -= 14;
  if (input.heads.length === 0) {
    text("None published in this range.", MARGIN, { color: MUTED });
    y -= ROW;
  }
  for (const h of input.heads) {
    room(1, false);
    text(h.date, MARGIN);
    text(`#${h.seq}`, 110, { font: mono, size: 7.5 });
    text(h.hash, 186, { font: mono, size: 7.5 });
    y -= ROW;
  }

  y -= 10;
  room(3, false);
  text("Records, oldest first", MARGIN, { font: bold, size: 10 });
  y -= 14;
  header();
  if (recorded === 0) text("No evidence was recorded in this range.", MARGIN, { color: MUTED });
  for (const r of input.records) {
    room(1, true);
    text(r.seq, COLUMNS[0].x, { font: mono, size: 7 });
    text(r.recordedAt.replace("T", " ").slice(0, 19), COLUMNS[1].x, { font: mono, size: 7 });
    text(r.testId, COLUMNS[2].x, { font: mono, size: 7 });
    text(r.status.replace("_", " "), COLUMNS[3].x, { size: 7.5 });
    text(r.hash, COLUMNS[4].x, { font: mono, size: 6.2 });
    text(r.prevHash, COLUMNS[5].x, { font: mono, size: 6.2 });
    y -= ROW;
  }

  const pages = doc.getPages();
  pages.forEach((p, i) => {
    const footer = printable(`Assay evidence export · ${input.orgName} · ${input.from} to ${input.to} · page ${i + 1} of ${pages.length}`);
    p.drawText(footer, { x: MARGIN, y: MARGIN - 14, font: sans, size: 7, color: MUTED });
  });
  return doc.save();
}
