import type { ModelProvider } from "./provider";

/** Hands out start times at least `minIntervalMs` apart, across every caller that shares it. */
export function createPacer(minIntervalMs: number, sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms)), now = () => Date.now()) {
  let next = 0;
  return async () => {
    if (minIntervalMs <= 0) return;
    const start = Math.max(now(), next);
    next = start + minIntervalMs;
    const wait = start - now();
    if (wait > 0) await sleep(wait);
  };
}

/** The provider, but each call first waits its turn on the pacer. */
export function paced(provider: ModelProvider, pace: () => Promise<void>): ModelProvider {
  return { name: provider.name, model: provider.model, complete: async (req) => (await pace(), provider.complete(req)) };
}
