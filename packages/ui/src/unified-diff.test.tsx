import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { SplitDiffRow } from "./split-diff";
import { UnifiedDiff, unifiedLines } from "./unified-diff";

const rows: SplitDiffRow[] = [
  { kind: "gap", lines: 3 },
  { kind: "row", left: { no: 4, text: "}", kind: "same" }, right: { no: 4, text: "}", kind: "same" } },
  { kind: "row", left: { no: 5, text: "acl = public", kind: "del" }, right: { no: 5, text: "acl = private", kind: "add" } },
  { kind: "row", left: null, right: { no: 6, text: "log = true", kind: "add" } },
  { kind: "row", left: null, right: { no: 7, text: "", kind: "add" } },
];

describe("UnifiedDiff", () => {
  it("puts removed lines before added ones and drops gaps", () => {
    expect(unifiedLines(rows).map((l) => `${l.kind} ${l.text}`)).toEqual(["same }", "del acl = public", "add acl = private", "add log = true", "add "]);
  });

  it("starts at the first change, says what each line is, and drops blank lines at the end", () => {
    render(<UnifiedDiff rows={rows} label="infra/s3.tf" />);
    const region = screen.getByRole("region", { name: "infra/s3.tf" });
    expect([...region.querySelectorAll("li")].map((li) => li.dataset.kind)).toEqual(["del", "add", "add"]);
    expect(region.textContent).toContain("Removed: acl = public");
  });

  it("counts what it leaves out", () => {
    render(<UnifiedDiff rows={rows} label="infra/s3.tf" limit={2} />);
    expect(screen.getByText("and 1 more changed line")).toBeTruthy();
  });
});
