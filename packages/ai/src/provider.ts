export type Msg = { role: "user" | "assistant"; content: string };
export type Usage = { tokensIn: number; tokensOut: number };
export type ReasoningEffort = "low" | "medium" | "high";
/** `reasoningEffort` overrides the provider's default for this call (reasoning models only). */
export type CompletionRequest = { system: string; messages: Msg[]; maxTokens: number; temperature: number; json?: boolean; reasoningEffort?: ReasoningEffort };
export type Completion = { text: string; usage: Usage };

/** One model behind one API. Every model call in Assay goes through generate(), never straight here. */
export interface ModelProvider {
  /** e.g. "openai-compatible", "fake" */
  readonly name: string;
  readonly model: string;
  complete(req: CompletionRequest): Promise<Completion>;
}

/** A provider failed to answer. `retryable` covers rate limits, timeouts and 5xx; the job queue retries those. */
export class ProviderError extends Error {
  constructor(
    readonly provider: string,
    readonly status: number | null,
    message: string,
    readonly retryable: boolean,
  ) {
    super(message);
    this.name = "ProviderError";
  }
}
