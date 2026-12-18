import { describe, expect, it } from "vitest";
import { AiEnv, providersFromEnv } from "./config";
import { createOpenAICompatibleProvider } from "./openai-compatible";
import { ProviderError } from "./provider";

type Call = { url: string; init: RequestInit };

function fakeFetch(respond: (call: Call) => Response | Promise<Response>) {
  const calls: Call[] = [];
  const fn: typeof fetch = async (input, init) => {
    const call = { url: String(input), init: init ?? {} };
    calls.push(call);
    return respond(call);
  };
  return { fn, calls };
}

const ok = (content: string | null) => Response.json({ choices: [{ message: { content }, finish_reason: "stop" }], usage: { prompt_tokens: 120, completion_tokens: 40 } });
const req = { system: "sys", messages: [{ role: "user" as const, content: "hi" }], maxTokens: 900, temperature: 0.2, json: true };

describe("OpenAI-compatible provider", () => {
  it("sends the chat shape with JSON mode, auth and reasoning effort, and maps usage", async () => {
    const { fn, calls } = fakeFetch(() => ok('{"a":1}'));
    const p = createOpenAICompatibleProvider({ baseUrl: "https://api.groq.com/openai/v1/", apiKey: "k-test", model: "openai/gpt-oss-120b", reasoningEffort: "low", fetch: fn });
    expect(await p.complete(req)).toEqual({ text: '{"a":1}', usage: { tokensIn: 120, tokensOut: 40 } });
    expect(calls[0]?.url).toBe("https://api.groq.com/openai/v1/chat/completions");
    expect(new Headers(calls[0]?.init.headers).get("authorization")).toBe("Bearer k-test");
    expect(JSON.parse(String(calls[0]?.init.body))).toEqual({
      model: "openai/gpt-oss-120b",
      messages: [{ role: "system", content: "sys" }, { role: "user", content: "hi" }],
      max_tokens: 900,
      temperature: 0.2,
      response_format: { type: "json_object" },
      reasoning_effort: "low",
    });
  });

  it("lets a request's reasoning effort override the configured default", async () => {
    const { fn, calls } = fakeFetch(() => ok("{}"));
    const p = createOpenAICompatibleProvider({ baseUrl: "https://x.test/v1", model: "m", reasoningEffort: "low", fetch: fn });
    await p.complete({ ...req, reasoningEffort: "high" });
    expect(JSON.parse(String(calls[0]?.init.body))).toMatchObject({ reasoning_effort: "high" });
  });

  it("sends no auth header or extras when not configured (Ollama)", async () => {
    const { fn, calls } = fakeFetch(() => ok(null));
    const p = createOpenAICompatibleProvider({ baseUrl: "http://localhost:11434/v1", model: "llama3.2", fetch: fn });
    expect((await p.complete({ ...req, json: false })).text).toBe("");
    expect(new Headers(calls[0]?.init.headers).has("authorization")).toBe(false);
    const body = JSON.parse(String(calls[0]?.init.body)) as Record<string, unknown>;
    expect(body).not.toHaveProperty("response_format");
    expect(body).not.toHaveProperty("reasoning_effort");
  });

  it.each([
    [429, true],
    [503, true],
    [400, false],
    [401, false],
  ])("maps HTTP %i to a ProviderError (retryable: %s) without echoing the prompt", async (status, retryable) => {
    const { fn } = fakeFetch(() => Response.json({ error: { message: "nope" } }, { status }));
    const p = createOpenAICompatibleProvider({ baseUrl: "https://x.test/v1", model: "m", fetch: fn });
    const error = await p.complete({ ...req, system: "PROMPT-TEXT" }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ProviderError);
    expect(error).toMatchObject({ status, retryable, message: `The model provider answered ${status}: nope` });
    expect((error as Error).message).not.toContain("PROMPT-TEXT");
  });

  it("tells a daily limit from a per-minute one, keeps the reset time, hides the org id, and reports limit headers", async () => {
    const seen: unknown[] = [];
    const daily = fakeFetch(() =>
      Response.json(
        { error: { message: "Rate limit reached for model `m` in organization `org_secret123` service tier `on_demand` on requests per day (RPD): Limit 100, Used 100, Requested 1. Please try again in 14m24s." } },
        { status: 429, headers: { "x-ratelimit-remaining-requests": "0", "x-ratelimit-reset-requests": "14m24s" } },
      ),
    );
    const p = createOpenAICompatibleProvider({ baseUrl: "https://x.test/v1", model: "m", fetch: daily.fn, now: () => 0, onLimits: (l) => void seen.push(l) });
    const error = (await p.complete(req).catch((e: unknown) => e)) as ProviderError;
    expect(error).toMatchObject({ status: 429, scope: "day", retryAfterMs: 864_000 });
    expect(error.message).not.toContain("org_secret123");
    expect(seen).toEqual([{ remainingRequests: 0, requestsResetAt: 864_000 }]);
    const minute = fakeFetch(() => Response.json({ error: { message: "Rate limit reached on tokens per minute (TPM)" } }, { status: 429, headers: { "retry-after": "7" } }));
    await expect(createOpenAICompatibleProvider({ baseUrl: "https://x.test/v1", model: "m", fetch: minute.fn }).complete(req)).rejects.toMatchObject({ scope: "minute", retryAfterMs: 7000 });
  });

  it("asks for strict structured output when given a schema, and drops to JSON mode for good if refused", async () => {
    const formats: unknown[] = [];
    let n = 0;
    const { fn } = fakeFetch((call) => {
      formats.push((JSON.parse(String(call.init.body)) as { response_format?: unknown }).response_format);
      return n++ === 0 ? Response.json({ error: { message: "response_format json_schema is not supported" } }, { status: 400 }) : ok("{}");
    });
    const p = createOpenAICompatibleProvider({ baseUrl: "https://x.test/v1", model: "m", fetch: fn });
    const schema = { name: "agent_x", schema: { type: "object", properties: {}, required: [], additionalProperties: false } };
    expect((await p.complete({ ...req, json: true, schema })).text).toBe("{}");
    await p.complete({ ...req, json: true, schema });
    expect(formats).toEqual([{ type: "json_schema", json_schema: { name: "agent_x", strict: true, schema: schema.schema } }, { type: "json_object" }, { type: "json_object" }]);
  });

  it("hands back a reply Groq refused as invalid JSON, so generate() can repair it", async () => {
    const { fn } = fakeFetch(() => Response.json({ error: { message: "Failed to generate JSON.", code: "json_validate_failed", failed_generation: '{"title": "Ac' } }, { status: 400 }));
    const p = createOpenAICompatibleProvider({ baseUrl: "https://x.test/v1", model: "m", fetch: fn });
    expect(await p.complete({ ...req, json: true })).toEqual({ text: '{"title": "Ac', usage: { tokensIn: 0, tokensOut: 0 } });
    await expect(p.complete({ ...req, json: false })).rejects.toMatchObject({ status: 400 });
  });

  it("uses the fallback key when only it is set, and the primary first when both are", async () => {
    const keys: (string | null)[] = [];
    const { fn } = fakeFetch((call) => (keys.push(new Headers(call.init.headers).get("authorization")), ok("{}")));
    const only = providersFromEnv(AiEnv.parse({ AI_BASE_URL: "https://x.test/v1", AI_MODEL_FAST: "m", AI_API_KEY_FALLBACK: "k-second" }), fn);
    await only?.("fast").complete(req);
    const both = providersFromEnv(AiEnv.parse({ AI_BASE_URL: "https://x.test/v1", AI_MODEL_FAST: "m", AI_API_KEY: "k-first", AI_API_KEY_FALLBACK: "k-second" }), fn);
    await both?.("fast").complete(req);
    expect(keys).toEqual(["Bearer k-second", "Bearer k-first"]);
  });

  it("turns a timeout and an unreadable reply into retryable errors", async () => {
    const slow = fakeFetch(() => Promise.reject(Object.assign(new Error("t"), { name: "TimeoutError" })));
    await expect(createOpenAICompatibleProvider({ baseUrl: "https://x.test/v1", model: "m", fetch: slow.fn }).complete(req)).rejects.toMatchObject({
      message: "The model didn't answer in time.",
      retryable: true,
    });
    const odd = fakeFetch(() => Response.json({ hello: "world" }));
    await expect(createOpenAICompatibleProvider({ baseUrl: "https://x.test/v1", model: "m", fetch: odd.fn }).complete(req)).rejects.toMatchObject({ retryable: true });
  });
});

describe("providersFromEnv", () => {
  it("is null without a model, and maps careful to fast unless set", () => {
    expect(providersFromEnv(AiEnv.parse({}))).toBeNull();
    const route = providersFromEnv(AiEnv.parse({ AI_BASE_URL: "https://api.groq.com/openai/v1", AI_API_KEY: "k", AI_MODEL_FAST: "openai/gpt-oss-120b" }));
    expect(route?.("fast").model).toBe("openai/gpt-oss-120b");
    expect(route?.("careful")).toBe(route?.("fast"));
    expect(route?.("check")).toBe(route?.("fast"));
    const split = providersFromEnv(AiEnv.parse({ AI_BASE_URL: "https://x.test/v1", AI_MODEL_FAST: "small", AI_MODEL_CAREFUL: "big" }));
    expect(split?.("careful").model).toBe("big");
  });

  it("routes the check tier to its own model, sharing a provider when models repeat", () => {
    const route = providersFromEnv(AiEnv.parse({ AI_BASE_URL: "https://x.test/v1", AI_MODEL_FAST: "small", AI_MODEL_CAREFUL: "big", AI_MODEL_CHECK: "other-family" }));
    expect(route?.("check").model).toBe("other-family");
    const same = providersFromEnv(AiEnv.parse({ AI_BASE_URL: "https://x.test/v1", AI_MODEL_FAST: "m", AI_MODEL_CAREFUL: "m", AI_MODEL_CHECK: "m" }));
    expect(same?.("check")).toBe(same?.("careful"));
  });

  it("refuses half a configuration", () => {
    expect(() => AiEnv.parse({ AI_BASE_URL: "https://x.test/v1" })).toThrow("AI_MODEL_FAST");
    expect(() => AiEnv.parse({ AI_MODEL_FAST: "m" })).toThrow("AI_BASE_URL");
    expect(() => AiEnv.parse({ AI_BASE_URL: "https://x.test/v1", AI_MODEL_FAST: "m", AI_REASONING_EFFORT: "max" })).toThrow();
  });
});
