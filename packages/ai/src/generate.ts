import { createHash } from "node:crypto";
import type { z } from "zod";
import type { Msg, ModelProvider, ReasoningEffort, Usage } from "./provider";
import { assertNoSecrets } from "./secrets";
import { strictJsonSchema } from "./strict-schema";

/** fast: short, cheap tasks. careful: the writing that matters. check: judging another agent's output. */
export type Tier = "fast" | "careful" | "check";

/** One agent: its prompt, its input and output schemas, and how hot it runs. */
export type AgentSpec<I, O> = {
  id: string;
  promptVersion: string;
  tier: Tier;
  temperature: number;
  maxTokens: number;
  /** For reasoning models; unset uses the provider's default (AI_REASONING_EFFORT). */
  reasoningEffort?: ReasoningEffort;
  /** Ask the provider to enforce the output's shape while decoding (strict structured outputs). */
  strictSchema?: boolean;
  input: z.ZodType<I>;
  output: z.ZodType<O>;
  render(input: I): { system: string; user: string };
  /** Checks a schema can't express (e.g. no invented values). Problems count as an invalid reply. */
  check?(input: I, output: O): string[] | Promise<string[]>;
};

/** What agent_runs keeps: the input as a hash only. */
export type AgentRunRecord = {
  agent: string;
  promptVersion: string;
  provider: string;
  model: string;
  inputSha256: string;
  output: unknown;
  valid: boolean;
  usage: Usage;
  latencyMs: number;
};

export type RunCtx = {
  orgId: string;
  providerFor(tier: Tier): ModelProvider;
  log(record: AgentRunRecord): Promise<void>;
};

export class AgentOutputError extends Error {
  constructor(
    readonly agent: string,
    readonly problems: string[],
  ) {
    super(`${agent} gave no valid answer after one repair: ${problems.slice(0, 3).join("; ")}`);
    this.name = "AgentOutputError";
  }
}

const MAX_LOGGED_TEXT = 4000;

/** Models often wrap JSON in a code fence even in JSON mode. */
export function tryJson(text: string): unknown {
  const trimmed = text.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/, "$1");
  try {
    return JSON.parse(trimmed);
  } catch {
    return undefined;
  }
}

async function problemsOf<I, O>(agent: AgentSpec<I, O>, input: I, text: string): Promise<{ problems: string[]; data?: O }> {
  const raw = tryJson(text);
  if (raw === undefined) return { problems: ["The reply was not valid JSON."] };
  const parsed = agent.output.safeParse(raw);
  if (!parsed.success) return { problems: parsed.error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`) };
  const extra = (await agent.check?.(input, parsed.data)) ?? [];
  return extra.length > 0 ? { problems: extra } : { problems: [], data: parsed.data };
}

/**
 * The only way to call a model: validated input, a secret scan, schema-checked JSON output,
 * one repair round, and a logged run for every attempt.
 */
export async function generate<I, O>(agent: AgentSpec<I, O>, input: unknown, ctx: RunCtx): Promise<O> {
  const typed = agent.input.parse(input);
  const prompt = agent.render(typed);
  assertNoSecrets(`${prompt.system}\n${prompt.user}`);
  const inputSha256 = createHash("sha256").update(JSON.stringify(prompt)).digest("hex");
  const provider = ctx.providerFor(agent.tier);
  let messages: Msg[] = [{ role: "user", content: prompt.user }];
  const schema = agent.strictSchema ? { name: agent.id.replace(/[^a-zA-Z0-9_-]/g, "_"), schema: strictJsonSchema(agent.output) } : undefined;

  let problems: string[] = [];
  for (let attempt = 0; attempt < 2; attempt++) {
    const started = performance.now();
    const res = await provider.complete({ system: prompt.system, messages, maxTokens: agent.maxTokens, temperature: agent.temperature, reasoningEffort: agent.reasoningEffort, json: true, ...(schema ? { schema } : {}) });
    const latencyMs = Math.round(performance.now() - started);
    const parsed = await problemsOf(agent, typed, res.text);
    // A cut-off reply fails for being cut off; its other problems are symptoms, and naming them
    // would send the retry after the wrong fix.
    const result = parsed.data === undefined && res.truncated ? { problems: [`The reply was cut off at the length limit (${agent.maxTokens} tokens). Keep the reasoning short and the reply within the limit: fewer, shorter sentences.`] } : parsed;
    problems = result.problems;
    await ctx.log({
      agent: agent.id,
      promptVersion: agent.promptVersion,
      provider: provider.name,
      model: provider.model,
      inputSha256,
      output: result.data ?? { invalid: problems, text: res.text.slice(0, MAX_LOGGED_TEXT) },
      valid: result.data !== undefined,
      usage: res.usage,
      latencyMs,
    });
    if (result.data !== undefined) return result.data;
    const list = `- ${problems.join("\n- ")}\nReply again with JSON only, matching the shape you were given.`;
    // A reply that isn't JSON has nothing in it to repair, and a model shown its own broken brackets
    // tends to copy them, so that retry starts from the original question.
    messages =
      tryJson(res.text) === undefined
        ? [{ role: "user", content: `${prompt.user}\n\nAn earlier reply to this was not usable:\n${list}` }]
        : [...messages, { role: "assistant", content: res.text }, { role: "user", content: `That reply was not usable:\n${list}` }];
  }
  throw new AgentOutputError(agent.id, problems);
}
