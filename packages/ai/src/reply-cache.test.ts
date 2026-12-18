import { mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createFakeProvider } from "./fake";
import { withReplyCache } from "./reply-cache";

describe("withReplyCache", () => {
  it("answers an identical request from disk, and asks the model for anything different", async () => {
    const dir = mkdtempSync(join(tmpdir(), "assay-cache-"));
    const model = createFakeProvider(["first", "second"]);
    let hits = 0;
    const cached = withReplyCache(model, dir, { onHit: () => hits++ });
    const req = { system: "s", messages: [{ role: "user" as const, content: "u" }], maxTokens: 10, temperature: 0 };
    expect((await cached.complete(req)).text).toBe("first");
    expect((await cached.complete(req)).text).toBe("first");
    expect((await cached.complete({ ...req, reasoningEffort: "high" })).text).toBe("second");
    expect([model.requests.length, hits, readdirSync(dir).length]).toEqual([2, 1, 2]);
  });
});
