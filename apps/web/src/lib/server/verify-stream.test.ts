// @vitest-environment node
import { createMemoryStorage, type VerifyResult } from "@assay/ledger";
import { beforeEach, describe, expect, it, vi } from "vitest";

const audit = vi.hoisted(() => ({ writeAudit: vi.fn() }));
vi.mock("@assay/auth", () => audit);
vi.mock("@assay/db", () => ({ withTenant: (_orgId: string, fn: (tx: object) => unknown) => fn({}) }));
const { verifyStream } = await import("./verify-stream");

async function events(stream: ReadableStream<Uint8Array>) {
  const text = await new Response(stream).text();
  return text
    .trim()
    .split("\n\n")
    .map((block) => JSON.parse(block.split("\n").find((l) => l.startsWith("data: "))?.slice(6) ?? "null") as Record<string, unknown>);
}

const storage = createMemoryStorage();
const chainOf = (total: bigint, result: (n: bigint) => VerifyResult) => ({
  length: async () => total,
  verify: async (_orgId: string, options: { onProgress?: (seq: bigint) => void }) => {
    const r = result(total);
    const last = r.ok ? total : r.brokenAt - 1n;
    for (let seq = 1n; seq <= last; seq++) options.onProgress?.(seq);
    return r;
  },
});

beforeEach(() => audit.writeAudit.mockReset());

describe("verifyStream", () => {
  it("streams start, throttled progress in order, then done; and audits the result", async () => {
    const deps = chainOf(600n, (n) => ({ ok: true, head: { seq: n, hash: Buffer.from("ab", "hex") } }));
    const out = await events(verifyStream("o1", "u1", new AbortController().signal, { storage, ...deps }));
    expect(out[0]).toEqual({ type: "start", total: "600" });
    const progress = out.filter((e) => e.type === "progress").map((e) => Number(e.seq));
    expect(progress.length).toBeLessThanOrEqual(61);
    expect(progress).toEqual([...progress].sort((a, b) => a - b));
    expect(progress.at(-1)).toBe(600);
    expect(out.at(-1)).toEqual({ type: "done", ok: true, head: { seq: "600", hash: "ab" } });
    expect(audit.writeAudit.mock.calls[0]?.[1]).toMatchObject({ orgId: "o1", actorUserId: "u1", action: "ledger.verified", details: { ok: true, seq: "600" } });
  });

  it("names the broken record", async () => {
    const deps = chainOf(5n, () => ({ ok: false, brokenAt: 3n, reason: "Its stored payload has changed since it was recorded." }));
    const out = await events(verifyStream("o1", "u1", new AbortController().signal, { storage, ...deps }));
    expect(out.filter((e) => e.type === "progress").map((e) => e.seq)).toEqual(["1", "2"]);
    expect(out.at(-1)).toEqual({ type: "done", ok: false, brokenAt: "3", reason: "Its stored payload has changed since it was recorded." });
    expect(audit.writeAudit.mock.calls[0]?.[1]).toMatchObject({ details: { ok: false, brokenAt: "3" } });
  });

  it("says verification couldn't finish when the store is unreachable", async () => {
    const out = await events(verifyStream("o1", "u1", new AbortController().signal, { storage, length: async () => 3n, verify: async () => Promise.reject(new Error("ECONNRESET")) }));
    expect(out.at(-1)).toMatchObject({ type: "done", ok: false, reason: expect.stringContaining("couldn't finish") });
    expect(audit.writeAudit).not.toHaveBeenCalled();
  });
});
