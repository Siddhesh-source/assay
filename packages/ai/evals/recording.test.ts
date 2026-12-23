import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { createRecorder, readRecording, replay, stale } from "./recording";

const dir = mkdtempSync(join(tmpdir(), "assay-evals-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe("recording", () => {
  it("resumes after a stop, and asks again for a changed case or prompt", async () => {
    const path = join(dir, "recorded.json");
    const a = { id: "a", version: "1", body: "one" };
    const b = { id: "b", version: "1", body: "two" };
    expect(stale(readRecording(path), [a, b])).toEqual(["a", "b"]);
    createRecorder(path, [a, b]).save(a, "m", ["reply"]);
    expect(stale(readRecording(path), [a, b])).toEqual(["b"]);
    createRecorder(path, [a, b]).save(b, "m", ["other"]);
    const both = readRecording(path);
    expect(stale(both, [a, b])).toEqual([]);
    expect(stale(both, [{ ...a, body: "edited" }, b])).toEqual(["a"]);
    expect(stale(both, [a, { ...b, version: "2" }])).toEqual(["b"]);
    expect((await replay(both, "a").complete({ system: "", messages: [], maxTokens: 1, temperature: 0 })).text).toBe("reply");
  });
});
