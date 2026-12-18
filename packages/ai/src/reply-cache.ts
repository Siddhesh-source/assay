import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import type { CompletionRequest, ModelProvider } from "./provider";

const Cached = z.object({ text: z.string(), usage: z.object({ tokensIn: z.number(), tokensOut: z.number() }) });

/** The cache key: everything that shapes the reply. */
export const requestKey = (model: string, req: CompletionRequest) =>
  createHash("sha256").update(JSON.stringify({ model, system: req.system, messages: req.messages, maxTokens: req.maxTokens, temperature: req.temperature, json: req.json ?? false, reasoningEffort: req.reasoningEffort ?? null, schema: req.schema ?? null })).digest("hex");

/**
 * Replies saved on disk by request: an identical request is answered from the file instead of
 * the model. For development and eval re-runs only, where a code change shouldn't re-buy every
 * call; production never caches (each draft should see the model fresh).
 */
export function withReplyCache(provider: ModelProvider, dir: string, opts: { onHit?: () => void } = {}): ModelProvider {
  mkdirSync(dir, { recursive: true });
  return {
    name: provider.name,
    model: provider.model,
    complete: async (req) => {
      const file = join(dir, `${requestKey(provider.model, req)}.json`);
      try {
        const hit = Cached.parse(JSON.parse(readFileSync(file, "utf8")));
        opts.onHit?.();
        return hit;
      } catch {
        const res = await provider.complete(req);
        writeFileSync(file, JSON.stringify(res));
        return res;
      }
    },
  };
}
