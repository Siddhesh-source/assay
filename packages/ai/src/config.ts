import { z } from "zod";
import { createOpenAICompatibleProvider } from "./openai-compatible";
import { createPacer, paced } from "./pace";
import { createRateGate, gated, withFallback, withRetry } from "./rate-limits";
import type { ModelProvider } from "./provider";
import type { Tier } from "./generate";

const optional = z.string().trim().transform((v) => v || undefined).optional();

/** AI_* env: one OpenAI-compatible endpoint, a model per tier. Unset means no model calls. */
export const AiEnv = z
  .object({
    AI_BASE_URL: optional.pipe(z.url().optional()),
    AI_API_KEY: optional,
    /** A second key for the same endpoint, used only when the primary hits a limit or is rejected. */
    AI_API_KEY_FALLBACK: optional,
    AI_MODEL_FAST: optional,
    AI_MODEL_CAREFUL: optional,
    /** The model that judges another agent's output. A different model family has different blind spots. */
    AI_MODEL_CHECK: optional,
    AI_REASONING_EFFORT: optional.pipe(z.enum(["low", "medium", "high"]).optional()),
    /** Minimum gap between calls from this process, for free tiers (Groq: 10 a minute → 6500). */
    AI_MIN_INTERVAL_MS: z.coerce.number().int().min(0).max(120_000).default(0),
  })
  .refine((e) => !e.AI_BASE_URL || Boolean(e.AI_MODEL_FAST), { message: "AI_BASE_URL needs AI_MODEL_FAST." })
  .refine((e) => Boolean(e.AI_BASE_URL) || !(e.AI_API_KEY || e.AI_API_KEY_FALLBACK || e.AI_MODEL_FAST || e.AI_MODEL_CAREFUL || e.AI_MODEL_CHECK), {
    message: "AI_API_KEY and AI_MODEL_* need AI_BASE_URL.",
  });
export type AiEnv = z.infer<typeof AiEnv>;

/** A provider per tier, or null when no model is configured. `careful` and `check` fall back to the fast model. */
export function providersFromEnv(env: AiEnv, fetchFn?: typeof fetch): ((tier: Tier) => ModelProvider) | null {
  if (!env.AI_BASE_URL || !env.AI_MODEL_FAST) return null;
  const baseUrl = env.AI_BASE_URL;
  const pace = createPacer(env.AI_MIN_INTERVAL_MS);
  // Per key and model: the provider reports its limits to a gate, which waits for the token window
  // or stops early when the day's requests are gone; per-minute limits and outages are retried.
  const chain = (apiKey: string | undefined, model: string) => {
    const gate = createRateGate();
    const base = createOpenAICompatibleProvider({ baseUrl, apiKey, model, reasoningEffort: env.AI_REASONING_EFFORT, fetch: fetchFn, onLimits: gate.observe });
    return withRetry(paced(gated(base, gate), pace));
  };
  // With only a fallback key set, it simply is the key.
  const primaryKey = env.AI_API_KEY ?? env.AI_API_KEY_FALLBACK;
  const fallbackKey = env.AI_API_KEY && env.AI_API_KEY_FALLBACK && env.AI_API_KEY_FALLBACK !== env.AI_API_KEY ? env.AI_API_KEY_FALLBACK : undefined;
  const make = (model: string) => (fallbackKey ? withFallback(chain(primaryKey, model), chain(fallbackKey, model)) : chain(primaryKey, model));
  const fast = make(env.AI_MODEL_FAST);
  const models = new Map([[env.AI_MODEL_FAST, fast]]);
  const tierModel = (model: string | undefined) => {
    if (!model) return fast;
    const existing = models.get(model) ?? make(model);
    models.set(model, existing);
    return existing;
  };
  const careful = tierModel(env.AI_MODEL_CAREFUL);
  const check = tierModel(env.AI_MODEL_CHECK);
  return (tier) => (tier === "careful" ? careful : tier === "check" ? check : fast);
}
