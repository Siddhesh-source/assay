import { AppError } from "@assay/auth";

export const MAX_QUESTIONS = 300;
export const MAX_QUESTION_CHARS = 2000;

/** RFC 4180 rows: quoted cells may hold the delimiter, doubled quotes and line breaks. */
export function parseDelimited(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const endRow = () => {
    row.push(cell);
    rows.push(row);
    row = [];
    cell = "";
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text.charAt(i);
    if (quoted) {
      if (ch !== '"') cell += ch;
      else if (text.charAt(i + 1) === '"') cell += text.charAt(++i);
      else quoted = false;
    } else if (ch === '"' && cell === "") quoted = true;
    else if (ch === delimiter) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n") endRow();
    else if (ch !== "\r") cell += ch;
  }
  if (cell || row.length) endRow();
  return rows;
}

const HEADER = /\b(?:questions?|requirements?|control descriptions?)\b/i;
const NOT_TEXT = /\b(?:ids?|no|nos|num|numbers?|ref|types?|categor(?:y|ies)|answers?)\b|#/i;
const isHeader = (c: string) => c.trim().length <= 40 && !c.includes("?") && HEADER.test(c) && !NOT_TEXT.test(c);

/** The questions in a table: the column headed "Question", or else the one with the longest text. */
function fromTable(rows: string[][]): string[] {
  // Some buyers put a title above the header row, so look a little way down for it.
  for (const [r, row] of rows.slice(0, 10).entries()) {
    const column = row.findIndex(isHeader);
    if (column >= 0) return rows.slice(r + 1).map((x) => x[column] ?? "");
  }
  const width = Math.max(0, ...rows.map((r) => r.length));
  const size = (c: number) => rows.reduce((n, r) => n + (r[c] ?? "").trim().length, 0);
  const longest = Array.from({ length: width }, (_, c) => c).sort((a, b) => size(b) - size(a))[0] ?? 0;
  return rows.map((r) => r[longest] ?? "");
}

const NUMBERING = /^\s*(?:(?:q(?:uestion)?\s*)?\d+(?:\.\d+)*\s*[.):]|[-*•])\s+/i;

/**
 * The questions in what a person pasted or uploaded. A CSV file is a table; pasted text is a table
 * when it has tabs (cells copied from a spreadsheet), otherwise one question per line.
 */
export function parseQuestions(content: string, format: "csv" | "text"): string[] {
  const text = content.replace(/^\uFEFF/, "");
  const firstLine = text.split("\n", 1)[0] ?? "";
  const count = (d: string) => firstLine.split(d).length;
  const table = format === "csv" || text.includes("\t");
  const delimiter = text.includes("\t") && count("\t") >= count(",") ? "\t" : count(";") > count(",") ? ";" : format === "csv" ? "," : "\t";
  const raw = table ? fromTable(parseDelimited(text, delimiter)) : text.split("\n");
  const questions = raw.map((q) => q.replace(NUMBERING, "").replace(/\s+/g, " ").trim()).filter(Boolean);
  if (questions.length === 0) throw new AppError("invalid_input", "We found no questions. Paste one per line, or upload a CSV with a Question column.");
  if (questions.length > MAX_QUESTIONS) throw new AppError("invalid_input", `That's ${questions.length} questions; one questionnaire holds up to ${MAX_QUESTIONS}. Split it into parts.`);
  const long = questions.findIndex((q) => q.length > MAX_QUESTION_CHARS);
  if (long >= 0) throw new AppError("invalid_input", `Question ${long + 1} is longer than ${MAX_QUESTION_CHARS} characters. Shorten it and try again.`);
  return questions;
}
