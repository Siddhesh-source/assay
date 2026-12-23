import { describe, expect, it } from "vitest";
import { replayEval, staleCases } from "../cli";
import { explainEval } from "./eval";

// CI replays the replies recorded from the real model (pnpm --filter @assay/ai eval:explain -- --live).
describe("explainer eval (recorded replies)", () => {
  it("has 60 findings over every control test, recorded with the current prompt", () => {
    expect(explainEval.cases).toHaveLength(60);
    expect(new Set(explainEval.cases.map((c) => c.input.test.id)).size).toBe(18);
    expect(staleCases(explainEval), "case or prompt changed: re-record with --live").toEqual([]);
  });

  it("meets the TDD bar: every case valid, no invented values kept", async () => {
    const report = await replayEval(explainEval);
    expect(report.results.filter((r) => !r.valid).map((r) => `${r.id}: ${r.firstTryProblems.join("; ")}`)).toEqual([]);
    expect(report.passed).toBe(true);
  });
});
