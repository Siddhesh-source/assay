import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { createFakeProvider } from "../../src/fake";
import { EvalCase, MAX_FALLBACK_RATE, PIPELINE_VERSION, runPolicyEval } from "./eval";

const read = (p: string): unknown => JSON.parse(readFileSync(fileURLToPath(new URL(p, import.meta.url)), "utf8"));
const cases = z.array(EvalCase).parse(read("./cases.json"));
const recorded = z.object({ model: z.string(), pipeline: z.string(), replies: z.record(z.string(), z.array(z.string())) }).parse(read("./recorded.json"));

// CI replays the replies recorded from the real models (pnpm --filter @assay/ai eval:policy -- --live).
describe("policy pipeline eval (recorded replies)", () => {
  it("was recorded with the current agents and skills", () => {
    expect(recorded.pipeline, "an agent prompt or skill changed: re-record with --live").toBe(PIPELINE_VERSION);
    expect(Object.keys(recorded.replies).sort()).toEqual(cases.map((c) => c.id).sort());
  });

  it("meets the T13 bar: every profile drafted and judged, every sentence verified, few fallbacks", async () => {
    // One scripted provider per case, shared by every tier: replies replay in call order.
    const providers = new Map(cases.map((c) => [c.id, createFakeProvider(recorded.replies[c.id] ?? [], recorded.model)]));
    const report = await runPolicyEval(cases, (c) => providers.get(c.id) ?? createFakeProvider([]));
    expect(report.results.filter((r) => !r.drafted).map((r) => `${r.id}: ${r.error}`)).toEqual([]);
    expect(report).toMatchObject({ cases: 10, drafted: 10, judgedAll: true, passed: true });
    expect(report.fallbackRate).toBeLessThanOrEqual(MAX_FALLBACK_RATE);
    for (const r of report.results) expect(r.cited, r.id).toBeGreaterThan(0);
  });
});
