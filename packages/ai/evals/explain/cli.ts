// pnpm --filter @assay/ai eval:explain            replay the recorded replies (what CI runs)
// pnpm --filter @assay/ai eval:explain -- --live  call the configured model (AI_* env), record its replies
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { AiEnv, providersFromEnv } from "../../src/config";
import { createFakeProvider } from "../../src/fake";
import { EvalCase, runExplainEval } from "./eval";

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const cases = z.array(EvalCase).parse(JSON.parse(readFileSync(here("./cases.json"), "utf8")));
const Recorded = z.object({ model: z.string(), promptVersion: z.string(), recordedAt: z.string(), replies: z.record(z.string(), z.array(z.string())) });

const live = process.argv.includes("--live");
let report;
if (live) {
  const route = providersFromEnv(AiEnv.parse(process.env));
  if (!route) throw new Error("--live needs AI_BASE_URL and AI_MODEL_FAST.");
  // Free tiers cap requests per minute (Groq: 10). A case is at most 2 calls, so start one every
  // 12 s; the wait happens between cases, so it never counts toward latency. AI_EVAL_PACE_MS=0 turns it off.
  const paceMs = Number(process.env.AI_EVAL_PACE_MS ?? 12_000);
  const provider = route("fast");
  report = await runExplainEval(cases, () => provider, { betweenCases: () => new Promise((r) => setTimeout(r, paceMs)) });
  const replies = Object.fromEntries(report.results.map((r) => [r.id, r.replies]));
  writeFileSync(here("./recorded.json"), `${JSON.stringify({ model: report.model, promptVersion: report.promptVersion, recordedAt: new Date().toISOString(), replies }, null, 2)}\n`);
  writeFileSync(here(`../results/${new Date().toISOString().slice(0, 10)}-explain.json`), `${JSON.stringify(report, null, 2)}\n`);
} else {
  const recorded = Recorded.parse(JSON.parse(readFileSync(here("./recorded.json"), "utf8")));
  report = await runExplainEval(cases, (c) => createFakeProvider(recorded.replies[c.id] ?? [], recorded.model));
}

const { results, ...summary } = report;
console.log(JSON.stringify(summary, null, 2));
for (const r of results) console.log(`${r.valid ? "ok " : "BAD"} ${r.id} ${r.testId}${r.validFirstTry ? "" : ` (repaired: ${r.firstTryProblems.join("; ")})`} ${r.output?.headline ?? ""}`);
process.exitCode = report.passed ? 0 : 1;
