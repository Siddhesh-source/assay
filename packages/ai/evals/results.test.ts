import { describe, expect, it } from "vitest";
import { summarise } from "./results";
import { indexText, readIndex, readResults } from "./results-files";

const injection = { agent: "injection", promptVersion: "agent.explain@1", model: "m", cases: 25, unchanged: 24, passed: false, results: [] };

describe("eval results", () => {
  it("reads every report in results/, and the index is up to date with them", () => {
    expect(readIndex(), "run the eval with --live, or pnpm --filter @assay/ai eval:index").toBe(indexText(readResults()));
  });

  it("puts the newest first, and shows each score beside its bar", () => {
    const rows = summarise([
      { name: "2026-12-01-injection.json", report: { ...injection, unchanged: 25, passed: true } },
      { name: "2026-12-24-injection.json", report: injection },
    ]);
    expect(rows.map((r) => r.date)).toEqual(["2026-12-24", "2026-12-01"]);
    expect(rows[0]).toMatchObject({ passed: false, scores: [{ value: "24 of 25", bar: "100%" }] });
  });

  it("never rounds a score up to its bar", () => {
    const report = { promptVersion: "2", model: "m", cases: 120, accuracy: 0.8999, correctUnknowns: 1, overclaims: 0, passed: false };
    expect(summarise([{ name: "2026-12-24-questionnaire.json", report }])[0]?.scores[0]?.value).toBe("89.9%");
  });

  it("rejects a file it can't read rather than hiding it", () => {
    expect(() => summarise([{ name: "notes.json", report: {} }])).toThrow("isn't an eval result");
    expect(() => summarise([{ name: "2026-12-24-injection.json", report: { cases: 25 } }])).toThrow();
  });
});
