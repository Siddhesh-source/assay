import type { Completion, CompletionRequest, ModelProvider } from "./provider";

export type FakeReply = string | ((req: CompletionRequest) => string);
export type FakeProvider = ModelProvider & { readonly requests: CompletionRequest[] };

/** Scripted replies, in order, for tests and eval replays. Records every request it gets. */
export function createFakeProvider(replies: FakeReply[], model = "fake-model"): FakeProvider {
  const queue = [...replies];
  const requests: CompletionRequest[] = [];
  return {
    name: "fake",
    model,
    requests,
    async complete(req): Promise<Completion> {
      requests.push(structuredClone(req));
      const next = queue.shift();
      if (next === undefined) throw new Error("The fake provider ran out of scripted replies.");
      const text = typeof next === "function" ? next(req) : next;
      return { text, usage: { tokensIn: Math.ceil(JSON.stringify(req).length / 4), tokensOut: Math.ceil(text.length / 4) } };
    },
  };
}
