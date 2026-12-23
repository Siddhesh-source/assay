import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { z } from "zod";
import { createFakeProvider } from "../src/fake";
import { loadPrompt } from "../src/prompt-file";
import type { ModelProvider } from "../src/provider";

/**
 * Real replies, kept per case with a hash of the case and the prompt they answered. CI
 * replays them, so a changed prompt or an edited case can't pass on an old recording.
 */
export const Recording = z.object({
  model: z.string(),
  recordedAt: z.string(),
  cases: z.record(z.string(), z.object({ input: z.string(), replies: z.array(z.string()) })),
});
export type Recording = z.infer<typeof Recording>;

/** A case and the prompts it runs with. */
export type Versioned = { id: string; version: string; body: unknown };
/** The prompts' text, skills included, so rewording one without raising its version still shows. */
export const promptKey = (...names: string[]) => names.map(loadPrompt).map((p) => [p.version, p.system, p.user].join("\n")).join("\n").replaceAll("\r\n", "\n");

export const caseHash = (c: Versioned) => createHash("sha256").update(JSON.stringify([c.version, c.body])).digest("hex").slice(0, 16);

export const readRecording = (path: string): Recording | null => (existsSync(path) ? Recording.parse(JSON.parse(readFileSync(path, "utf8"))) : null);

/** Cases with no usable recording: never recorded, or their text or prompt changed since. */
export const stale = (recording: Recording | null, cases: readonly Versioned[]): string[] => cases.filter((c) => recording?.cases[c.id]?.input !== caseHash(c)).map((c) => c.id);

export const replay = (recording: Recording | null, id: string): ModelProvider => createFakeProvider(recording?.cases[id]?.replies ?? [], recording?.model);

/** Passes calls through and keeps what was said. */
export function listen(provider: ModelProvider, said: string[]): ModelProvider {
  return {
    name: provider.name,
    model: provider.model,
    complete: async (req) => {
      const res = await provider.complete(req);
      said.push(res.text);
      return res;
    },
  };
}

/** Saves after every case, so a run stopped by a daily limit carries on where it left off. */
export function createRecorder(path: string, cases: readonly Versioned[]) {
  const old = readRecording(path);
  const current: Recording = { model: old?.model ?? "", recordedAt: old?.recordedAt ?? "", cases: Object.fromEntries(Object.entries(old?.cases ?? {}).filter(([id]) => cases.some((c) => c.id === id))) };
  return {
    save(c: Versioned, model: string, replies: string[]) {
      Object.assign(current, { model, recordedAt: new Date().toISOString() });
      current.cases[c.id] = { input: caseHash(c), replies };
      writeFileSync(path, `${JSON.stringify(current, null, 2)}\n`);
    },
  };
}
