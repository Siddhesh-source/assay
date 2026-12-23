// pnpm --filter @assay/ai eval:index   rebuild results-index.json after adding or removing a result by hand
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { indexText, readResults } from "./results-files";

writeFileSync(fileURLToPath(new URL("./results-index.json", import.meta.url)), indexText(readResults()));
