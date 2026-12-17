import { z } from "zod";
import { ProviderError, type Completion, type CompletionRequest, type ModelProvider } from "./provider";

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
};

const Reply = z.object({
  choices: z.array(z.object({ message: z.object({ content: z.string().nullable() }), finish_reason: z.string().nullish() })).min(1),
  usage: z.object({ prompt_tokens: z.number(), completion_tokens: z.number() }).partial().optional(),
});

const ErrorBody = z.object({ error: z.object({ message: z.string() }).partial() }).partial();

/** Chat Completions over HTTP: Groq, OpenRouter, Gemini's OpenAI endpoint, Ollama, vLLM. */
export function createOpenAICompatibleProvider(config: OpenAICompatibleConfig): ModelProvider {
  const name = "openai-compatible";
  const doFetch = config.fetch ?? fetch;
  const url = `${config.baseUrl.replace(/\/+$/, "")}/chat/completions`;

  async function complete(req: CompletionRequest): Promise<Completion> {
    const body = {
      model: config.model,
      messages: [{ role: "system", content: req.system }, ...req.messages],
      max_tokens: req.maxTokens,
      temperature: req.temperature,
      ...(req.json ? { response_format: { type: "json_object" } } : {}),
      // Each agent sets its own effort: a one-paragraph explanation and a cited policy need different amounts of thought.
      ...((req.reasoningEffort ?? config.reasoningEffort) ? { reasoning_effort: req.reasoningEffort ?? config.reasoningEffort } : {}),
    };
    let res: Response;
    try {
      res = await doFetch(url, {
        method: "POST",
        headers: { "content-type": "application/json", ...(config.apiKey ? { authorization: `Bearer ${config.apiKey}` } : {}) },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(config.timeoutMs ?? 60_000),
      });
    } catch (error) {
      const timedOut = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
      throw new ProviderError(name, null, timedOut ? "The model didn't answer in time." : "Couldn't reach the model provider.", true);
    }
    if (!res.ok) {
      // Only the provider's own short message: never the request, which holds the prompt.
      const detail = ErrorBody.safeParse(await res.json().catch(() => ({}))).data?.error?.message?.slice(0, 200);
      throw new ProviderError(name, res.status, `The model provider answered ${res.status}${detail ? `: ${detail}` : "."}`, res.status === 429 || res.status >= 500);
    }
    const reply = Reply.safeParse(await res.json().catch(() => null));
    if (!reply.success) throw new ProviderError(name, res.status, "The model provider sent a reply we couldn't read.", true);
    const [choice] = reply.data.choices;
    return {
      text: choice?.message.content ?? "",
      usage: { tokensIn: reply.data.usage?.prompt_tokens ?? 0, tokensOut: reply.data.usage?.completion_tokens ?? 0 },
    };
  }

  return { name, model: config.model, complete };
}
