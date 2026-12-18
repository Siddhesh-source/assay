export type Msg = { role: "user" | "assistant"; content: string };
export type Usage = { tokensIn: number; tokensOut: number };
export type ReasoningEffort = "low" | "medium" | "high";
/** `reasoningEffort` overrides the provider's default for this call (reasoning models only). */
/** `schema`: the reply's JSON Schema, for providers that enforce it while decoding (strict structured outputs). */
export type CompletionRequest = { system: string; messages: Msg[]; maxTokens: number; temperature: number; json?: boolean; reasoningEffort?: ReasoningEffort; schema?: { name: string; schema: Record<string, unknown> } };
/** `truncated`: the reply stopped at maxTokens (reasoning models can spend the budget thinking). */
export type Completion = { text: string; usage: Usage; truncated?: boolean };

/** One model behind one API. Every model call in Assay goes through generate(), never straight here. */
export interface ModelProvider {
  /** e.g. "openai-compatible", "fake" */
  readonly name: string;
  readonly model: string;
  complete(req: CompletionRequest): Promise<Completion>;
}

/**
 * A provider failed to answer. `retryable` covers rate limits, timeouts and 5xx; the job queue
 * retries those. A rate limit says its `scope` (per minute, or the day's quota) and, when the
 * provider tells, how long until it resets.
 */
export class ProviderError extends Error {
  readonly scope?: "minute" | "day";
  readonly retryAfterMs?: number;
  constructor(
    readonly provider: string,
    readonly status: number | null,
    message: string,
    readonly retryable: boolean,
    extra: { scope?: "minute" | "day"; retryAfterMs?: number } = {},
  ) {
    super(message);
    this.name = "ProviderError";
    this.scope = extra.scope;
    this.retryAfterMs = extra.retryAfterMs;
  }
}
