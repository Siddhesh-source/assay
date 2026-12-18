import { describe, expect, it } from "vitest";
import { ProviderError, type CompletionRequest, type ModelProvider } from "./provider";
import { createRateGate, estimateTokens, gated, parseDuration, parseRateHeaders, withFallback, withRetry } from "./rate-limits";

const req: CompletionRequest = { system: "s".repeat(400), messages: [{ role: "user", content: "u".repeat(400) }], maxTokens: 1000, temperature: 0 };
const ok = { text: "ok", usage: { tokensIn: 1, tokensOut: 1 } };
/** A provider that answers from a script of results; errors are thrown. */
function scripted(name: string, results: (ProviderError | "ok")[]): ModelProvider & { calls: number } {
  const p = {
    name,
    model: "m",
    calls: 0,
    complete: async () => {
      const r = results[p.calls++];
      if (r === undefined) throw new Error(`${name} ran out of script`);
      if (r instanceof ProviderError) throw r;
      return ok;
    },
  };
  return p;
}
const limit = (scope: "minute" | "day", retryAfterMs?: number) => new ProviderError("p", 429, `limit (${scope})`, true, { scope, retryAfterMs });

describe("parsing", () => {
  it("reads Groq's durations and limit headers", () => {
    expect(parseDuration("2m59.56s")).toBe(179_560);
    expect(parseDuration("7.66s")).toBe(7660);
    expect(parseDuration("120ms")).toBe(120);
    expect(parseDuration("1h2m")).toBe(3_720_000);
    expect(parseDuration("30")).toBe(30_000);
    expect(parseDuration(null)).toBeUndefined();
    const headers = new Headers({ "x-ratelimit-remaining-requests": "99", "x-ratelimit-reset-requests": "14m24s", "x-ratelimit-remaining-tokens": "5800", "x-ratelimit-reset-tokens": "1.5s" });
    expect(parseRateHeaders(headers, 1000)).toEqual({ remainingRequests: 99, requestsResetAt: 865_000, remainingTokens: 5800, tokensResetAt: 2500 });
    expect(parseRateHeaders(new Headers(), 0)).toBeNull();
    expect(estimateTokens(req)).toBe(1200);
  });
});

describe("createRateGate", () => {
  it("waits for the token window when a call won't fit, and not otherwise", async () => {
    const waits: number[] = [];
    const gate = createRateGate({ now: () => 0, sleep: async (ms) => void waits.push(ms) });
    await gate.before("p", 5000);
    gate.observe({ remainingTokens: 6000, tokensResetAt: 4000 });
    await gate.before("p", 5000);
    gate.observe({ remainingTokens: 900 });
    await gate.before("p", 5000);
    expect(waits).toEqual([4000]);
  });

  it("fails early, without a call, when the day's requests are gone; waits when they're back soon", async () => {
    const waits: number[] = [];
    const gate = createRateGate({ now: () => 0, maxWaitMs: 60_000, sleep: async (ms) => void waits.push(ms) });
    gate.observe({ remainingRequests: 0, requestsResetAt: 30_000 });
    await gate.before("p", 1);
    expect(waits).toEqual([30_000]);
    gate.observe({ remainingRequests: 0, requestsResetAt: 7_200_000 });
    await expect(gate.before("p", 1)).rejects.toMatchObject({ scope: "day", retryable: false, message: "The model's request limit is used up; it resets in about 2 h." });
    const inner = scripted("p", ["ok"]);
    await expect(gated(inner, gate).complete(req)).rejects.toBeInstanceOf(ProviderError);
    expect(inner.calls).toBe(0);
  });
});

describe("withRetry", () => {
  it("waits out a per-minute limit as told, and backs off on outages", async () => {
    const waits: number[] = [];
    const inner = scripted("p", [limit("minute", 7660), new ProviderError("p", 503, "busy", true), "ok"]);
    expect(await withRetry(inner, { sleep: async (ms) => void waits.push(ms) }).complete(req)).toEqual(ok);
    expect(waits).toEqual([7660, 4000]);
  });

  it("doesn't retry a daily limit, a 4xx, or a wait longer than allowed", async () => {
    const sleep = async () => {};
    await expect(withRetry(scripted("p", [limit("day", 1000), "ok"]), { sleep }).complete(req)).rejects.toMatchObject({ scope: "day" });
    await expect(withRetry(scripted("p", [new ProviderError("p", 400, "bad", false), "ok"]), { sleep }).complete(req)).rejects.toMatchObject({ status: 400 });
    await expect(withRetry(scripted("p", [limit("minute", 120_000), "ok"]), { sleep, maxWaitMs: 60_000 }).complete(req)).rejects.toMatchObject({ retryAfterMs: 120_000 });
    await expect(withRetry(scripted("p", [limit("minute", 1), limit("minute", 1), "ok"]), { sleep, maxRetries: 1 }).complete(req)).rejects.toMatchObject({ scope: "minute" });
  });
});

describe("withFallback", () => {
  it("uses the second key only when the first hits a limit or is rejected, then skips the first until it resets", async () => {
    let t = 0;
    const switched: number[] = [];
    const primary = scripted("primary", [limit("day", 3_600_000), "ok"]);
    const fallback = scripted("fallback", ["ok", "ok"]);
    const p = withFallback(primary, fallback, { now: () => t, onSwitch: (_e, until) => void switched.push(until) });
    expect(await p.complete(req)).toEqual(ok);
    expect(await p.complete(req)).toEqual(ok);
    expect([primary.calls, fallback.calls, switched]).toEqual([1, 2, [3_600_000]]);
    t = 3_600_001;
    expect(await p.complete(req)).toEqual(ok);
    expect(primary.calls).toBe(2);
  });

  it("passes through problems another key can't fix", async () => {
    const primary = scripted("primary", [new ProviderError("p", 400, "bad request", false)]);
    const fallback = scripted("fallback", ["ok"]);
    await expect(withFallback(primary, fallback).complete(req)).rejects.toMatchObject({ status: 400 });
    expect(fallback.calls).toBe(0);
  });
});
