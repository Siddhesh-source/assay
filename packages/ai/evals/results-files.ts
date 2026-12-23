import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { summarise, type EvalResult, type EvalSetName } from "./results";

const dir = fileURLToPath(new URL("./results/", import.meta.url));
/** What /ops/evals imports. Outside results/, so that folder holds reports only. */
const INDEX = fileURLToPath(new URL("./results-index.json", import.meta.url));

const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;
export const readResults = (): EvalResult[] => summarise(readdirSync(dir).map((name) => ({ name, report: JSON.parse(readFileSync(`${dir}${name}`, "utf8")) as unknown })));
export const readIndex = () => readFileSync(INDEX, "utf8");
export const indexText = (rows: EvalResult[]) => json(rows);

/** Saves a live run and refreshes the index. Raw replies belong in the recording, not here. */
export function saveResult(set: EvalSetName, report: object) {
  writeFileSync(`${dir}${new Date().toISOString().slice(0, 10)}-${set}.json`, json(report));
  writeFileSync(INDEX, indexText(readResults()));
}
