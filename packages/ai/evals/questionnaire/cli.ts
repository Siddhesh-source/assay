// pnpm --filter @assay/ai eval:questionnaire            replay the recorded replies (what CI runs)
// pnpm --filter @assay/ai eval:questionnaire -- --live  call the configured model (AI_* env), record its replies
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { AiEnv, providersFromEnv } from "../../src/config";
import { createFakeProvider } from "../../src/fake";
import { EvalSet, runQuestionnaireEval } from "./eval";

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const set = EvalSet.parse(JSON.parse(readFileSync(here("./cases.json"), "utf8")));
const Recorded = z.object({ model: z.string(), replies: z.array(z.array(z.string())) });

let report;
if (process.argv.includes("--live")) {
  const route = providersFromEnv(AiEnv.parse(process.env));
  if (!route) throw new Error("--live needs AI_BASE_URL and AI_MODEL_FAST.");
  // No wait between batches: the provider already paces itself (AI_MIN_INTERVAL_MS and its rate gate).
  report = await runQuestionnaireEval(set, () => route("careful"));
  const { replies, ...result } = report;
  writeFileSync(here("./recorded.json"), `${JSON.stringify({ model: report.model, promptVersion: report.promptVersion, recordedAt: new Date().toISOString(), replies }, null, 2)}\n`);
  writeFileSync(here(`../results/${new Date().toISOString().slice(0, 10)}-questionnaire.json`), `${JSON.stringify(result, null, 2)}\n`);
} else {
  const recorded = Recorded.parse(JSON.parse(readFileSync(here("./recorded.json"), "utf8")));
  report = await runQuestionnaireEval(set, (i) => createFakeProvider(recorded.replies[i] ?? [], recorded.model));
}

const { results, replies: _replies, ...summary } = report;
console.log(JSON.stringify(summary, null, 2));
for (const r of results) console.log(`${r.correct ? "ok " : "BAD"} ${r.id} ${r.answer} [${r.citations.join(" ")}] ${r.confidence} ${r.review ? `(review: ${r.review}) ` : ""}${r.text}`);
process.exitCode = report.passed ? 0 : 1;
