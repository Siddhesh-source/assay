import { z } from "zod";
import { createOpenAICompatibleProvider } from "./openai-compatible";
import { createPacer, paced } from "./pace";
import type { ModelProvider } from "./provider";
import type { Tier } from "./generate";

const optional = z.string().trim().transform((v) => v || undefined).optional();

/** AI_* env: one OpenAI-compatible endpoint, a model per tier. Unset means no model calls. */
export const AiEnv = z
  .object({
    AI_BASE_URL: optional.pipe(z.url().optional()),
    AI_API_KEY: optional,
    AI_MODEL_FAST: optional,
    AI_MODEL_CAREFUL: optional,
    AI_REASONING_EFFORT: optional.pipe(z.enum(["low", "medium", "high"]).optional()),
    /** Minimum gap between calls from this process, for free tiers (Groq: 10 a minute → 6500). */
    AI_MIN_INTERVAL_MS: z.coerce.number().int().min(0).max(120_000).default(0),
  })
  .refine((e) => !e.AI_BASE_URL || Boolean(e.AI_MODEL_FAST), { message: "AI_BASE_URL needs AI_MODEL_FAST." })
  .refine((e) => Boolean(e.AI_BASE_URL) || !(e.AI_API_KEY || e.AI_MODEL_FAST || e.AI_MODEL_CAREFUL), {
    message: "AI_API_KEY and AI_MODEL_* need AI_BASE_URL.",
  });
export type AiEnv = z.infer<typeof AiEnv>;

/** A provider per tier, or null when no model is configured. `careful` falls back to the fast model. */
export function providersFromEnv(env: AiEnv, fetchFn?: typeof fetch): ((tier: Tier) => ModelProvider) | null {
  if (!env.AI_BASE_URL || !env.AI_MODEL_FAST) return null;
  const pace = createPacer(env.AI_MIN_INTERVAL_MS);
  const make = (model: string) =>
    paced(createOpenAICompatibleProvider({ baseUrl: env.AI_BASE_URL ?? "", apiKey: env.AI_API_KEY, model, reasoningEffort: env.AI_REASONING_EFFORT, fetch: fetchFn }), pace);
  const fast = make(env.AI_MODEL_FAST);
  const careful = env.AI_MODEL_CAREFUL && env.AI_MODEL_CAREFUL !== env.AI_MODEL_FAST ? make(env.AI_MODEL_CAREFUL) : fast;
  return (tier) => (tier === "fast" ? fast : careful);
}
