import { describe, expect, it } from "vitest";
import { z } from "zod";
import { createFakeProvider } from "./fake";
import { AgentOutputError, generate, tryJson, type AgentRunRecord, type AgentSpec } from "./generate";
import { SecretInPromptError } from "./secrets";

const agent: AgentSpec<{ name: string }, { greeting: string }> = {
  id: "test.greet",
  promptVersion: "1",
  tier: "fast",
  temperature: 0.2,
  maxTokens: 200,
  input: z.object({ name: z.string() }),
  output: z.object({ greeting: z.string().max(20) }),
  render: ({ name }) => ({ system: "Greet the person. JSON only.", user: `<name>${name}</name>` }),
  check: (input, out) => (out.greeting.includes(input.name) ? [] : ["The greeting must use the name."]),
};

function ctxWith(replies: string[]) {
  const provider = createFakeProvider(replies);
  const runs: AgentRunRecord[] = [];
  return { provider, runs, ctx: { orgId: "org-1", providerFor: () => provider, log: async (r: AgentRunRecord) => void runs.push(r) } };
}

describe("generate", () => {
  it("returns typed output from a valid reply and logs one valid run with a hashed input", async () => {
    const { ctx, runs, provider } = ctxWith(['{"greeting":"Hi Ada"}']);
    expect(await generate(agent, { name: "Ada" }, ctx)).toEqual({ greeting: "Hi Ada" });
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({ agent: "test.greet", promptVersion: "1", provider: "fake", valid: true, output: { greeting: "Hi Ada" } });
    expect(runs[0]?.inputSha256).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(runs)).not.toContain("<name>");
    expect(provider.requests[0]).toMatchObject({ json: true, temperature: 0.2, maxTokens: 200, system: "Greet the person. JSON only." });
  });

  it("repairs once: sends the problems back and accepts the second reply", async () => {
    const { ctx, runs, provider } = ctxWith(['{"greeting":"Hi there"}', '```json\n{"greeting":"Hello Ada"}\n```']);
    expect(await generate(agent, { name: "Ada" }, ctx)).toEqual({ greeting: "Hello Ada" });
    expect(runs.map((r) => r.valid)).toEqual([false, true]);
    expect(provider.requests[1]?.messages.map((m) => m.role)).toEqual(["user", "assistant", "user"]);
    expect(provider.requests[1]?.messages[2]?.content).toContain("The greeting must use the name.");
  });

  it("asks afresh after broken JSON, without showing the model its broken reply", async () => {
    const { ctx, runs, provider } = ctxWith(['{"greeting":[}', '{"greeting":"Hi Ada"}']);
    expect(await generate(agent, { name: "Ada" }, ctx)).toEqual({ greeting: "Hi Ada" });
    expect(runs.map((r) => r.valid)).toEqual([false, true]);
    const [retry, ...rest] = provider.requests[1]?.messages ?? [];
    expect(rest).toEqual([]);
    expect(retry?.role).toBe("user");
    expect(retry?.content).toContain("<name>Ada</name>");
    expect(retry?.content).toContain("not valid JSON");
    expect(retry?.content).not.toContain('{"greeting":[}');
  });

  it("treats a failed agent check like a schema failure, and gives up after one repair", async () => {
    const { ctx, runs } = ctxWith(['{"greeting":"Hi there"}', '{"greeting":"Hello, you, whoever you are"}']);
    const error = await generate(agent, { name: "Ada" }, ctx).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AgentOutputError);
    expect((error as AgentOutputError).problems).toEqual(["greeting: Too big: expected string to have <=20 characters"]);
    expect(runs).toHaveLength(2);
    expect(runs.every((r) => !r.valid)).toBe(true);
  });

  it("tells the retry a reply was cut off, instead of listing the symptoms of the cut", async () => {
    const { ctx, provider } = ctxWith(['{"greeting":"Hi', '{"greeting":"Hi Ada"}']);
    let calls = 0;
    const cutFirst = { ...provider, complete: async (req: Parameters<typeof provider.complete>[0]) => ({ ...(await provider.complete(req)), ...(calls++ === 0 ? { truncated: true } : {}) }) };
    expect(await generate(agent, { name: "Ada" }, { ...ctx, providerFor: () => cutFirst })).toEqual({ greeting: "Hi Ada" });
    const retry = provider.requests[1]?.messages.at(-1)?.content ?? "";
    expect(retry).toContain("cut off at the length limit (200 tokens)");
    expect(retry).not.toContain("not valid JSON");
  });

  it("never sends a prompt that carries a secret", async () => {
    const { ctx, provider, runs } = ctxWith(['{"greeting":"x"}']);
    await expect(generate(agent, { name: `${"AKIA"}${"Z".repeat(16)}` }, ctx)).rejects.toBeInstanceOf(SecretInPromptError);
    expect(provider.requests).toHaveLength(0);
    expect(runs).toHaveLength(0);
  });

  it("rejects input that fails the agent's schema before any call", async () => {
    const { ctx, provider } = ctxWith([]);
    await expect(generate(agent, { name: 42 }, ctx)).rejects.toThrow();
    expect(provider.requests).toHaveLength(0);
  });
});

describe("tryJson", () => {
  it("reads plain and fenced JSON and returns undefined otherwise", () => {
    expect(tryJson(' {"a":1} ')).toEqual({ a: 1 });
    expect(tryJson('```\n{"a":2}\n```')).toEqual({ a: 2 });
    expect(tryJson("sure! {")).toBeUndefined();
  });
});
