import { describe, expect, it } from "vitest";
import { evidenceHref } from "./evidence-href";
import { filtersOf, parseEvidenceParams } from "./evidence-params";

describe("evidence params", () => {
  it("keeps valid values, drops the rest, and swaps a reversed range", () => {
    const p = parseEvidenceParams({ criterion: "CC6.1", test: "aws-05", from: "2026-12-12", to: "2026-12-10", before: "x", r: "nope" });
    expect(p).toEqual({ criterion: "CC6.1", test: null, from: "2026-12-10", to: "2026-12-12", before: null, r: null });
    expect(filtersOf(p)).toEqual({ criterion: "CC6.1", from: "2026-12-10", to: "2026-12-12" });
  });

  it("builds a url with only what's set, under either base path", () => {
    const empty = parseEvidenceParams({});
    expect(evidenceHref("/acme/evidence", empty)).toBe("/acme/evidence");
    expect(evidenceHref("/audit/acme/evidence", { ...empty, test: "AWS-05", before: "40" })).toBe("/audit/acme/evidence?test=AWS-05&before=40");
  });
});
