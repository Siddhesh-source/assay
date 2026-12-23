import { describe, expect, it } from "vitest";
import { replayEval, staleCases } from "../cli";
import { questionnaireEval } from "./eval";

// CI replays the replies recorded from the real model (pnpm --filter @assay/ai eval:questionnaire -- --live).
describe("questionnaire eval (recorded replies)", () => {
  it("has 120 questions, recorded with the current prompt", () => {
    expect(questionnaireEval.cases.flatMap((b) => b.cases)).toHaveLength(120);
    expect(staleCases(questionnaireEval), "case or prompt changed: re-record with --live").toEqual([]);
  });

  it("meets the TDD bar, and never fills in a yes the sources do not support", async () => {
    const report = await replayEval(questionnaireEval);
    const wrong = report.results.filter((r) => !r.correct).map((r) => `${r.id}: ${r.answer} ${r.text}`);
    expect(report, wrong.join("\n")).toMatchObject({ overclaims: 0, passed: true });
  });
});
