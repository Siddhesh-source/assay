// A line diff for guardrails (changed-line cap) and the review screen (split diff). Pure, so the
// browser can import it from "@assay/remediation/diff".

export type DiffLine = { kind: "same" | "add" | "del"; text: string; oldNo: number | null; newNo: number | null };

/** Above this many lines per side we refuse to diff (and a guardrail refuses the change). */
export const MAX_DIFF_LINES = 4000;

const split = (text: string) => (text === "" ? [] : text.replace(/\r\n/g, "\n").split("\n"));

/** Longest-common-subsequence line diff. Small files only (see MAX_DIFF_LINES). */
export function diffLines(before: string, after: string): DiffLine[] {
  const a = split(before);
  const b = split(after);
  if (a.length > MAX_DIFF_LINES || b.length > MAX_DIFF_LINES) throw new RangeError("File too large to diff.");
  // Trim the common head and tail first: most edits are small, so the table stays tiny.
  let head = 0;
  while (head < a.length && head < b.length && a[head] === b[head]) head++;
  let tail = 0;
  while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
  const am = a.slice(head, a.length - tail);
  const bm = b.slice(head, b.length - tail);

  // lcs[i * w + j]: longest common subsequence of am[i..] and bm[j..].
  const w = bm.length + 1;
  const lcs = new Uint32Array((am.length + 1) * w);
  const at = (i: number, j: number) => lcs[i * w + j] ?? 0;
  for (let i = am.length - 1; i >= 0; i--) {
    for (let j = bm.length - 1; j >= 0; j--) {
      lcs[i * w + j] = am[i] === bm[j] ? at(i + 1, j + 1) + 1 : Math.max(at(i + 1, j), at(i, j + 1));
    }
  }

  const out: DiffLine[] = [];
  let oldNo = 0;
  let newNo = 0;
  const same = (text: string) => out.push({ kind: "same", text, oldNo: ++oldNo, newNo: ++newNo });
  a.slice(0, head).forEach(same);
  let i = 0;
  let j = 0;
  while (i < am.length || j < bm.length) {
    const left = am[i];
    const right = bm[j];
    if (left !== undefined && right !== undefined && left === right) {
      same(left);
      i++;
      j++;
    } else if (left !== undefined && (right === undefined || at(i + 1, j) >= at(i, j + 1))) {
      // Removals before additions, the way reviewers read a change.
      out.push({ kind: "del", text: left, oldNo: ++oldNo, newNo: null });
      i++;
    } else if (right !== undefined) {
      out.push({ kind: "add", text: right, oldNo: null, newNo: ++newNo });
      j++;
    }
  }
  a.slice(a.length - tail).forEach(same);
  return out;
}

/** Added plus removed lines. */
export function changedLineCount(before: string, after: string): number {
  return diffLines(before, after).filter((l) => l.kind !== "same").length;
}
