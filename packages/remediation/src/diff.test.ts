import { describe, expect, it } from "vitest";
import { splitDiff } from "./diff";

const lines = (n: number, from = 1) => Array.from({ length: n }, (_, i) => `line ${i + from}`);

describe("splitDiff", () => {
  it("pairs a replaced line side by side and keeps 3 lines of context", () => {
    const before = lines(10).join("\n");
    const after = [...lines(4), "line 5 changed", ...lines(5, 6)].join("\n");
    const rows = splitDiff(before, after);
    // 1 unchanged line hidden above, lines 2-8 shown, 2 hidden below.
    expect(rows[0]).toEqual({ kind: "gap", lines: 1 });
    expect(rows[1]).toEqual({ kind: "row", left: { no: 2, text: "line 2", kind: "same" }, right: { no: 2, text: "line 2", kind: "same" } });
    expect(rows[4]).toEqual({ kind: "row", left: { no: 5, text: "line 5", kind: "del" }, right: { no: 5, text: "line 5 changed", kind: "add" } });
    expect(rows).toHaveLength(9);
    expect(rows[8]).toEqual({ kind: "gap", lines: 2 });
  });

  it("shows pure additions with an empty left side and a new file as all additions", () => {
    const rows = splitDiff("a\nb", "a\nb\nc\nd");
    expect(rows.slice(-2)).toEqual([
      { kind: "row", left: null, right: { no: 3, text: "c", kind: "add" } },
      { kind: "row", left: null, right: { no: 4, text: "d", kind: "add" } },
    ]);
    expect(splitDiff("", "x\ny").every((r) => r.kind === "row" && r.left === null && r.right?.kind === "add")).toBe(true);
  });

  it("keeps an unequal block aligned: extra removals face empty cells", () => {
    const rows = splitDiff("keep\nold1\nold2\nold3", "keep\nnew1");
    expect(rows.slice(1)).toEqual([
      { kind: "row", left: { no: 2, text: "old1", kind: "del" }, right: { no: 2, text: "new1", kind: "add" } },
      { kind: "row", left: { no: 3, text: "old2", kind: "del" }, right: null },
      { kind: "row", left: { no: 4, text: "old3", kind: "del" }, right: null },
    ]);
  });
});
