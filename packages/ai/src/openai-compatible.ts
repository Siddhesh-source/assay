import { z } from "zod";
import { ProviderError, type Completion, type CompletionRequest, type ModelProvider } from "./provider";
import { parseDuration, parseRateHeaders, type RateLimits } from "./rate-limits";

export type OpenAICompatibleConfig = {
  /** e.g. https://api.groq.com/openai/v1 or http://localhost:11434/v1 */
  baseUrl: string;
  /** Optional: local servers like Ollama need none. */
  apiKey?: string;
  model: string;
  /** Reasoning models (gpt-oss): "low" keeps latency and token use down. Sent only when set. */
  reasoningEffort?: "low" | "medium" | "high";
  timeoutMs?: number;
  fetch?: typeof fetch;
  /** Called with the limits the provider reports on each reply (Groq's x-ratelimit-* headers). */
  onLimits?: (limits: RateLimits) => void;
  now?: () => number;
};

const Reply = z.object({
  choices: z.array(z.object({ message: z.object({ content: z.string().nullable() }), finish_reason: z.string().nullish() })).min(1),
  usage: z.object({ prompt_tokens: z.number(), completion_tokens: z.number() }).partial().optional(),
});

const ErrorBody = z.object({ error: z.object({ message: z.string(), code: z.string(), failed_generation: z.string() }).partial() }).partial();

/** Chat Completions over HTTP: Groq, OpenRouter, Gemini's OpenAI endpoint, Ollama, vLLM. */
export function createOpenAICompatibleProvider(config: OpenAICompatibleConfig): ModelProvider {
  const name = "openai-compatible";
  const doFetch = config.fetch ?? fetch;
  const url = `${config.baseUrl.replace(/\/+$/, "")}/chat/completions`;

  // Off once this model or endpoint has refused a strict schema; JSON mode plus Zod still apply.
  let strictRefused = false;

  async function complete(req: CompletionRequest): Promise<Completion> {
    const strict = Boolean(req.json && req.schema && !strictRefused);
    const body = {
      model: config.model,
      messages: [{ role: "system", content: req.system }, ...req.messages],
      max_tokens: req.maxTokens,
      temperature: req.temperature,
      ...(strict && req.schema
        ? { response_format: { type: "json_schema", json_schema: { name: req.schema.name, strict: true, schema: req.schema.schema } } }
        : req.json
          ? { response_format: { type: "json_object" } }
          : {}),
      // Each agent sets its own effort: a one-paragraph explanation and a cited policy need different amounts of thought.
      ...((req.reasoningEffort ?? config.reasoningEffort) ? { reasoning_effort: req.reasoningEffort ?? config.reasoningEffort } : {}),
    };
    let res: Response;
    try {
      res = await doFetch(url, {
        method: "POST",
        headers: { "content-type": "application/json", ...(config.apiKey ? { authorization: `Bearer ${config.apiKey}` } : {}) },
        body: JSON.stringify(body),
        // A careful draft can think for a minute; a timeout costs a whole retry.
        signal: AbortSignal.timeout(config.timeoutMs ?? 120_000),
      });
    } catch (error) {
      const timedOut = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
      throw new ProviderError(name, null, timedOut ? "The model didn't answer in time." : "Couldn't reach the model provider.", true);
    }
    const limits = parseRateHeaders(res.headers, (config.now ?? Date.now)());
    if (limits) config.onLimits?.(limits);
    if (!res.ok) {
      // Only the provider's own short message: never the request, which holds the prompt.
      const body = ErrorBody.safeParse(await res.json().catch(() => ({}))).data?.error;
      // In JSON mode Groq refuses a reply that doesn't parse (400 json_validate_failed) and hands the
      // text back. That is the model's answer, not an outage: return it, so generate() repairs it
      // like any other bad JSON instead of the job failing outright.
      if (req.json && res.status === 400 && body?.failed_generation !== undefined) return { text: body.failed_generation, usage: { tokensIn: 0, tokensOut: 0 } };
      // A model or endpoint without strict structured outputs refuses the schema: drop to JSON mode
      // for good and send this request again.
      if (strict && res.status === 400) {
        strictRefused = true;
        return complete(req);
      }
      const full = body?.message ?? "";
      const detail = full.replace(/organization `[^`]*`/g, "organization").slice(0, 200);
      // Groq names the limit it hit: "... on requests per day (RPD)" or "... tokens per minute (TPM)".
      const scope = res.status === 429 ? (/per day|\(RPD\)|\(TPD\)/i.test(full) ? ("day" as const) : ("minute" as const)) : undefined;
      const retryAfterMs = parseDuration(res.headers.get("retry-after")) ?? (/try again in ([\dhms.]+)/i.exec(full) ? parseDuration(/try again in ([\dhms.]+)/i.exec(full)?.[1] ?? null) : undefined);
      throw new ProviderError(name, res.status, `The model provider answered ${res.status}${detail ? `: ${detail}` : "."}`, res.status === 429 || res.status >= 500, { scope, retryAfterMs });
    }
    const reply = Reply.safeParse(await res.json().catch(() => null));
    if (!reply.success) throw new ProviderError(name, res.status, "The model provider sent a reply we couldn't read.", true);
    const [choice] = reply.data.choices;
    return {
      text: choice?.message.content ?? "",
      usage: { tokensIn: reply.data.usage?.prompt_tokens ?? 0, tokensOut: reply.data.usage?.completion_tokens ?? 0 },
      ...(choice?.finish_reason === "length" ? { truncated: true } : {}),
    };
  }

  return { name, model: config.model, complete };
}
