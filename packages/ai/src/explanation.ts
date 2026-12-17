import { z } from "zod";

/**
 * The explainer's output (docs/tdd.md "Agent 1"). Kept apart from the agent so screens can parse a
 * stored explanation without loading the prompt file: import it from "@assay/ai/explanation".
 */
export const Explanation = z.object({
  headline: z.string().min(1).max(70),
  why_it_matters: z.string().min(1).max(600),
  what_we_saw: z.string().min(1).max(600),
  auditor_angle: z.string().min(1).max(600),
  effort: z.enum(["minutes", "hours", "days"]),
});
export type Explanation = z.infer<typeof Explanation>;
