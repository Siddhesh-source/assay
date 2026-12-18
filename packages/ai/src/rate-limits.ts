import { ProviderError, type CompletionRequest, type ModelProvider } from "./provider";

// Rate-limit handling for every model call. Free tiers cap requests per minute and per day, and
// tokens per minute (Groq counts a request's max_tokens against that). A pipeline makes several
// calls per job, so a limit hit halfway must cost a wait, not the requests already spent.

export type Sleep = (ms: number) => Promise<void>;
const realSleep: Sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** What the provider last said about its limits (Groq's x-ratelimit-* headers). Times are absolute. */
export type RateLimits = { remainingRequests?: number; requestsResetAt?: number; remainingTokens?: number; tokensResetAt?: number };

/** "2m59.56s", "7.66s", "120ms", "1h2m" → milliseconds. */
export function parseDuration(text: string | null): number | undefined {
  if (!text) return undefined;
  if (/^\d+(\.\d+)?$/.test(text.trim())) return Math.round(Number(text) * 1000);
  let ms = 0;
  let matched = false;
  for (const m of text.matchAll(/(\d+(?:\.\d+)?)(ms|h|m|s)/g)) {
    matched = true;
    const n = Number(m[1]);
    ms += m[2] === "h" ? n * 3_600_000 : m[2] === "m" ? n * 60_000 : m[2] === "s" ? n * 1000 : n;
  }
  return matched ? Math.round(ms) : undefined;
}

export function parseRateHeaders(headers: Headers, now: number): RateLimits | null {
  const num = (name: string) => {
    const v = headers.get(name);
    return v === null || v.trim() === "" || Number.isNaN(Number(v)) ? undefined : Number(v);
  };
  const at = (name: string) => {
    const d = parseDuration(headers.get(name));
    return d === undefined ? undefined : now + d;
  };
  const limits: RateLimits = {
    remainingRequests: num("x-ratelimit-remaining-requests"),
    requestsResetAt: at("x-ratelimit-reset-requests"),
    remainingTokens: num("x-ratelimit-remaining-tokens"),
    tokensResetAt: at("x-ratelimit-reset-tokens"),
  };
  return Object.values(limits).some((v) => v !== undefined) ? limits : null;
}

/** Rough tokens a request reserves: its prompt (~4 characters a token) plus its max_tokens. */
export const estimateTokens = (req: CompletionRequest) => Math.ceil((req.system.length + req.messages.reduce((n, m) => n + m.content.length, 0)) / 4) + req.maxTokens;

const human = (ms: number) => (ms >= 3_600_000 ? `${Math.ceil(ms / 3_600_000)} h` : ms >= 60_000 ? `${Math.ceil(ms / 60_000)} min` : `${Math.ceil(ms / 1000)} s`);

/**
 * One gate per model. Before a call: if the day's requests are gone, fail now (don't spend a call
 * to hear it); if this call's tokens won't fit the minute's window, wait for the window to reset.
 */
export function createRateGate(opts: { maxWaitMs?: number; sleep?: Sleep; now?: () => number } = {}) {
  const sleep = opts.sleep ?? realSleep;
  const now = opts.now ?? (() => Date.now());
  const maxWaitMs = opts.maxWaitMs ?? 60_000;
  let limits: RateLimits = {};
  return {
    observe(next: RateLimits) {
      limits = { ...limits, ...next };
    },
    current: () => ({ ...limits }),
    async before(provider: string, need: number) {
      const t = now();
      if (limits.remainingRequests === 0 && limits.requestsResetAt && limits.requestsResetAt > t) {
        const wait = limits.requestsResetAt - t;
        if (wait > maxWaitMs) throw new ProviderError(provider, 429, `The model's request limit is used up; it resets in about ${human(wait)}.`, false, { scope: "day", retryAfterMs: wait });
        await sleep(wait);
      } else if (limits.remainingTokens !== undefined && limits.remainingTokens < need && limits.tokensResetAt && limits.tokensResetAt > t) {
        await sleep(Math.min(limits.tokensResetAt - t, maxWaitMs));
      }
    },
  };
}
export type RateGate = ReturnType<typeof createRateGate>;

export function gated(provider: ModelProvider, gate: RateGate): ModelProvider {
  return { name: provider.name, model: provider.model, complete: async (req) => (await gate.before(provider.name, estimateTokens(req)), provider.complete(req)) };
}

/**
 * Retries what waiting can fix: a per-minute 429 (after its retry-after), a 5xx or a timeout, with
 * backoff, at most `maxRetries` times and never longer than `maxWaitMs` per wait. A daily limit or
 * a 4xx fails at once: retrying can't help, and the queue's retry gives a clear failure.
 */
export function withRetry(provider: ModelProvider, opts: { maxRetries?: number; maxWaitMs?: number; sleep?: Sleep; onRetry?: (e: ProviderError, waitMs: number) => void } = {}): ModelProvider {
  const sleep = opts.sleep ?? realSleep;
  const maxRetries = opts.maxRetries ?? 3;
  const maxWaitMs = opts.maxWaitMs ?? 60_000;
  return {
    name: provider.name,
    model: provider.model,
    complete: async (req) => {
      for (let attempt = 0; ; attempt++) {
        try {
          return await provider.complete(req);
        } catch (error) {
          if (!(error instanceof ProviderError) || !error.retryable || error.scope === "day" || attempt >= maxRetries) throw error;
          const wait = error.retryAfterMs ?? 2000 * 2 ** attempt;
          if (wait > maxWaitMs) throw error;
          opts.onRetry?.(error, wait);
          await sleep(wait);
        }
      }
    },
  };
}

/** Errors another key can fix: its own limits, a rejected key, a provider outage. */
const keyProblem = (e: ProviderError) => e.status === 401 || e.status === 403 || e.status === 429 || (e.status !== null && e.status >= 500);

/**
 * The same model behind a second API key, used only when the primary can't answer: its rate limit
 * is hit, it's rejected, or the provider fails. After a limit, the primary is skipped until it
 * resets (as the provider reported). Both keys must belong to separate quotas for this to help.
 */
export function withFallback(primary: ModelProvider, fallback: ModelProvider, opts: { now?: () => number; onSwitch?: (e: ProviderError, untilMs: number) => void } = {}): ModelProvider {
  const now = opts.now ?? (() => Date.now());
  let primaryResumesAt = 0;
  return {
    name: primary.name,
    model: primary.model,
    complete: async (req) => {
      if (now() < primaryResumesAt) return fallback.complete(req);
      try {
        return await primary.complete(req);
      } catch (error) {
        if (!(error instanceof ProviderError) || !keyProblem(error)) throw error;
        const pause = error.status === 401 || error.status === 403 ? 3_600_000 : (error.retryAfterMs ?? (error.scope === "day" ? 3_600_000 : 60_000));
        primaryResumesAt = now() + pause;
        opts.onSwitch?.(error, pause);
        return fallback.complete(req);
      }
    },
  };
}
