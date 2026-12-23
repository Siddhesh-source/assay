import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { createFakeProvider } from "../../src/fake";
import { questionnaireAgent } from "../../src/questionnaire";
import { EvalSet, runQuestionnaireEval } from "./eval";

const read = (p: string): unknown => JSON.parse(readFileSync(fileURLToPath(new URL(p, import.meta.url)), "utf8"));
const set = EvalSet.parse(read("./cases.json"));
const recorded = z.object({ model: z.string(), promptVersion: z.string(), replies: z.array(z.array(z.string())) }).parse(read("./recorded.json"));

// CI replays the replies recorded from the real model (pnpm --filter @assay/ai eval:questionnaire -- --live).
describe("questionnaire eval (recorded replies)", () => {
  it("was recorded with the current prompt version", () => {
    expect(recorded.promptVersion, "prompt changed: re-record with --live").toBe(questionnaireAgent.promptVersion);
  });

  it("meets the TDD bar, and never fills in a yes the sources do not support", async () => {
    const report = await runQuestionnaireEval(set, (i) => createFakeProvider(recorded.replies[i] ?? [], recorded.model));
    const wrong = report.results.filter((r) => !r.correct).map((r) => `${r.id}: ${r.answer} ${r.text}`);
    expect(report, wrong.join("\n")).toMatchObject({ cases: 24, overclaims: 0, passed: true });
  });
});
