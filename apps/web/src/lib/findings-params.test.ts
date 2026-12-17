import { describe, expect, it } from "vitest";
import { findingsHref, parseFindingsParams } from "./findings-params";

const ID = "0190f4c0-0000-7000-8000-000000000001";

describe("findings URL state", () => {
  it("parses filters and the open finding, dropping anything unknown", () => {
    expect(parseFindingsParams({})).toEqual({ status: "active", severity: [], f: null });
    expect(parseFindingsParams({ status: "resolved", severity: "high,bogus,critical", f: ID })).toEqual({ status: "resolved", severity: ["critical", "high"], f: ID });
    expect(parseFindingsParams({ status: "nope", severity: ["low", "high"], f: "../x" })).toEqual({ status: "active", severity: ["low"], f: null });
  });

  it("builds hrefs without defaults, and round-trips", () => {
    expect(findingsHref("acme", { status: "active", severity: [], f: null })).toBe("/acme/findings");
    const p = { status: "all", severity: ["critical", "high"], f: ID } as const;
    const href = findingsHref("acme", { ...p, severity: [...p.severity] });
    expect(href).toBe(`/acme/findings?status=all&severity=critical%2Chigh&f=${ID}`);
    expect(parseFindingsParams(Object.fromEntries(new URL(href, "http://x").searchParams))).toEqual({ ...p, severity: ["critical", "high"] });
  });
});
