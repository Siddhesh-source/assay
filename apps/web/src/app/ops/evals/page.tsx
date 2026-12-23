import { evalResults } from "@assay/ai/eval-results";
import type { Metadata } from "next";
import { EvalsView } from "../../../components/ops/evals-view";

export const metadata: Metadata = { title: "Agent evals", robots: { index: false, follow: false } };

/** Internal: how each agent scored, by model and prompt version. The ops layout admits staff only. */
export default function EvalsPage() {
  return <EvalsView results={evalResults} />;
}
