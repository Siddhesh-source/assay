import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { explainAgent } from "../../src/explain";
import { createFakeProvider } from "../../src/fake";
import { EvalCase, runExplainEval } from "./eval";

const read = (p: string): unknown => JSON.parse(readFileSync(fileURLToPath(new URL(p, import.meta.url)), "utf8"));
const cases = z.array(EvalCase).parse(read("./cases.json"));
const recorded = z.object({ model: z.string(), promptVersion: z.string(), replies: z.record(z.string(), z.array(z.string())) }).parse(read("./recorded.json"));

// CI replays the replies recorded from the real model (pnpm --filter @assay/ai eval:explain -- --live).
describe("explainer eval (recorded replies)", () => {
  it("was recorded with the current prompt version", () => {
    expect(recorded.promptVersion, "prompt changed: re-record with --live").toBe(explainAgent.promptVersion);
    expect(Object.keys(recorded.replies).sort()).toEqual(cases.map((c) => c.id).sort());
  });

  it("meets the TDD bar: every case valid, no invented values kept", async () => {
    const report = await runExplainEval(cases, (c) => createFakeProvider(recorded.replies[c.id] ?? [], recorded.model));
    expect(report.results.filter((r) => !r.valid).map((r) => `${r.id}: ${r.firstTryProblems.join("; ")}`)).toEqual([]);
    expect(report).toMatchObject({ cases: 10, valid: 10, passed: true });
  });
});
