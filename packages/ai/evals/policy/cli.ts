// pnpm --filter @assay/ai eval:policy            replay the recorded replies (what CI runs)
// pnpm --filter @assay/ai eval:policy -- --live  call the configured model (AI_* env), record its replies
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { AiEnv, providersFromEnv } from "../../src/config";
import { createFakeProvider } from "../../src/fake";
import { EvalCase, runPolicyEval } from "./eval";

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const cases = z.array(EvalCase).parse(JSON.parse(readFileSync(here("./cases.json"), "utf8")));
const Recorded = z.object({ model: z.string(), promptVersion: z.string(), recordedAt: z.string(), replies: z.record(z.string(), z.array(z.string())) });

const live = process.argv.includes("--live");
let report;
if (live) {
  const route = providersFromEnv(AiEnv.parse(process.env));
  if (!route) throw new Error("--live needs AI_BASE_URL and AI_MODEL_FAST (careful falls back to it).");
  // Free tiers cap requests per minute (Groq: 10). A case is at most 2 long calls (Groq also caps tokens per minute), so start one every
  // 60 s; the wait happens between cases, so it never counts toward latency. AI_EVAL_PACE_MS=0 turns it off.
  const paceMs = Number(process.env.AI_EVAL_PACE_MS ?? 60_000);
  const provider = route("careful");
  report = await runPolicyEval(cases, () => provider, { betweenCases: () => new Promise((r) => setTimeout(r, paceMs)), progress: (line) => console.log(`[${new Date().toISOString().slice(11, 19)}] ${line}`) });
  const replies = Object.fromEntries(report.results.map((r) => [r.id, r.replies]));
  writeFileSync(here("./recorded.json"), `${JSON.stringify({ model: report.model, promptVersion: report.promptVersion, recordedAt: new Date().toISOString(), replies }, null, 2)}\n`);
  writeFileSync(here(`../results/${new Date().toISOString().slice(0, 10)}-policy.json`), `${JSON.stringify(report, null, 2)}\n`);
} else {
  const recorded = Recorded.parse(JSON.parse(readFileSync(here("./recorded.json"), "utf8")));
  report = await runPolicyEval(cases, (c) => createFakeProvider(recorded.replies[c.id] ?? [], recorded.model));
}

const { results, ...summary } = report;
console.log(JSON.stringify(summary, null, 2));
for (const r of results) console.log(`${r.valid ? "ok " : "BAD"} ${r.id} ${r.policyKey} cites ${r.cited}/${r.offered}, ${r.openQuestions} questions, ${r.words} words${r.validFirstTry ? "" : ` (repaired: ${r.firstTryProblems.join("; ")})`}`);
process.exitCode = report.passed ? 0 : 1;
