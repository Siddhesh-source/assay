import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { type z } from "zod";
import { AiEnv, providersFromEnv } from "../src/config";
import type { Tier } from "../src/generate";
import type { ModelProvider } from "../src/provider";
import { createRecorder, listen, readRecording, replay, stale, type Versioned } from "./recording";
import { saveResult } from "./results-files";
import type { EvalSetName } from "./results";

export const evalPath = (set: EvalSetName, file: string) => fileURLToPath(new URL(`./${set}/${file}`, import.meta.url));
export const readCases = <T>(set: EvalSetName, schema: z.ZodType<T>): T => schema.parse(JSON.parse(readFileSync(evalPath(set, "cases.json"), "utf8")));

type EvalRun<C, R> = {
  set: EvalSetName;
  cases: readonly C[];
  versioned: (c: C) => Versioned;
  tier: (c: C) => Tier;
  /** Scores these cases, asking the given provider. */
  run: (cases: readonly C[], providerFor: (c: C) => ModelProvider) => Promise<R>;
  /** One line per result for the terminal. */
  lines: (report: R) => string[];
};

/** Scores the recorded replies: what CI does on every change. */
export function replayEval<C, R>(e: EvalRun<C, R>): Promise<R> {
  const recording = readRecording(evalPath(e.set, "recorded.json"));
  return e.run(e.cases, (c) => replay(recording, e.versioned(c).id));
}
export const staleCases = <C, R>(e: EvalRun<C, R>): string[] => stale(readRecording(evalPath(e.set, "recorded.json")), e.cases.map(e.versioned));

/**
 * eval:<set>            score the recorded replies
 * eval:<set> -- --live  first ask the configured model (AI_* env) for every case whose text or
 *                       prompt changed; with --fresh, for all of them. A stopped run resumes.
 */
export async function evalCli<C, R extends { passed: boolean; model: string }>(e: EvalRun<C, R>) {
  const live = process.argv.includes("--live");
  if (live) {
    const route = providersFromEnv(AiEnv.parse(process.env));
    if (!route) throw new Error("--live needs AI_BASE_URL and AI_MODEL_FAST.");
    const ids = process.argv.includes("--fresh") ? e.cases.map((c) => e.versioned(c).id) : staleCases(e);
    const recorder = createRecorder(evalPath(e.set, "recorded.json"), e.cases.map(e.versioned));
    for (const c of e.cases) {
      const v = e.versioned(c);
      if (!ids.includes(v.id)) continue;
      const replies: string[] = [];
      const provider = listen(route(e.tier(c)), replies);
      const report = await e.run([c], () => provider);
      recorder.save(v, provider.model, replies);
      console.log(`${new Date().toISOString().slice(11, 19)} ${e.lines(report).join("\n         ")}`);
    }
  }
  const report = await replayEval(e);
  if (live) saveResult(e.set, report);
  console.log(e.lines(report).join("\n"));
  console.log(report.passed ? "Bar met." : "Bar missed.");
  process.exitCode = report.passed ? 0 : 1;
}
