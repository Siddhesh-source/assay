// pnpm --filter @assay/ai eval:policy            replay the recorded replies (what CI runs)
// pnpm --filter @assay/ai eval:policy -- --live  call the configured models (AI_* env), record replies and a trace
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { AiEnv, providersFromEnv } from "../../src/config";
import { createFakeProvider } from "../../src/fake";
import { EvalCase, runPolicyEval } from "./eval";

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const cases = z.array(EvalCase).parse(JSON.parse(readFileSync(here("./cases.json"), "utf8")));
const Recorded = z.object({ model: z.string(), pipeline: z.string(), recordedAt: z.string(), replies: z.record(z.string(), z.array(z.string())) });
const stamp = () => new Date().toISOString().slice(11, 19);
const progress = (line: string) => console.log(`[${stamp()}] ${line}`);

const live = process.argv.includes("--live");
let report;
if (live) {
  const route = providersFromEnv(AiEnv.parse(process.env));
  if (!route) throw new Error("--live needs AI_BASE_URL and AI_MODEL_FAST.");
  // Free tiers cap requests per minute; the wait is between cases, so it never counts toward latency.
  const paceMs = Number(process.env.AI_EVAL_PACE_MS ?? 20_000);
  mkdirSync(here("./.traces"), { recursive: true });
  const tracePath = here(`./.traces/${new Date().toISOString().replace(/[:.]/g, "-")}.jsonl`);
  progress(`trace: ${tracePath}`);
  report = await runPolicyEval(cases, (_c, tier) => route(tier), {
    betweenCases: () => new Promise((r) => setTimeout(r, paceMs)),
    progress,
    trace: (caseId, event) => appendFileSync(tracePath, `${JSON.stringify({ at: new Date().toISOString(), caseId, ...event })}\n`),
  });
  const models = { careful: route("careful").model, fast: route("fast").model, check: route("check").model };
  progress(`models: ${JSON.stringify(models)}`);
  const replies = Object.fromEntries(report.results.map((r) => [r.id, r.replies]));
  writeFileSync(here("./recorded.json"), `${JSON.stringify({ model: JSON.stringify(models), pipeline: report.pipeline, recordedAt: new Date().toISOString(), replies }, null, 2)}\n`);
  const { results, ...summary } = report;
  writeFileSync(here(`../results/${new Date().toISOString().slice(0, 10)}-policy.json`), `${JSON.stringify({ ...summary, results: results.map(({ replies: _r, ...rest }) => rest) }, null, 2)}\n`);
} else {
  const recorded = Recorded.parse(JSON.parse(readFileSync(here("./recorded.json"), "utf8")));
  // One scripted provider per case, shared by every tier: replies replay in call order.
  const providers = new Map(cases.map((c) => [c.id, createFakeProvider(recorded.replies[c.id] ?? [], recorded.model)]));
  report = await runPolicyEval(cases, (c) => providers.get(c.id) ?? createFakeProvider([]), { progress });
}

const { results, ...summary } = report;
console.log(JSON.stringify(summary, null, 2));
for (const r of results) console.log(`${r.drafted ? "ok " : "BAD"} ${r.id} ${r.policyKey} cites ${r.cited}/${r.offered}, ${r.questions} questions${r.report ? `, first pass ${JSON.stringify(r.report.firstPass)}` : ` ${r.error ?? ""}`}`);
process.exitCode = report.passed ? 0 : 1;
