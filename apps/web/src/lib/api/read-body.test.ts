// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { readText } from "./read-body";

const post = (body: BodyInit | null, headers: Record<string, string> = {}) => new Request("http://localhost/", { method: "POST", body, headers, duplex: "half" } as RequestInit);

describe("readText", () => {
  it("returns the body, characters split across chunks included", async () => {
    const bytes = new TextEncoder().encode("naïve ✓");
    const body = new ReadableStream<Uint8Array>({
      start(c) {
        for (const b of bytes) c.enqueue(new Uint8Array([b]));
        c.close();
      },
    });
    expect(await readText(post(body), 100)).toBe("naïve ✓");
    expect(await readText(post(null), 100)).toBe("");
  });

  it("counts bytes, not characters", async () => {
    expect(await readText(post("éé"), 4)).toBe("éé");
    expect(await readText(post("éé"), 3)).toBeNull();
  });

  it("refuses on the declared length without reading", async () => {
    expect(await readText(post("x", { "content-length": "9999" }), 100)).toBeNull();
  });

  it("stops an endless body at the limit, whatever length it declared", async () => {
    const cancel = vi.fn();
    let sent = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(c) {
        sent += 1000;
        c.enqueue(new Uint8Array(1000));
      },
      cancel,
    });
    expect(await readText(post(body, { "content-length": "10" }), 5000)).toBeNull();
    expect(cancel).toHaveBeenCalledOnce();
    expect(sent).toBeLessThan(10_000);
  });
});
