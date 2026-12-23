import index from "./results-index.json";
import { EvalResults, type EvalResult } from "./results";

export type { EvalResult };
/** Every live eval run, newest first, for the internal page. Bundled at build time: a deploy shows its own runs. */
export const evalResults = EvalResults.parse(index);
