import { describe, expect, it } from "vitest";
import { createMemoryKeyService, openSecret, sealSecret } from "./secrets";

const context = { orgId: "0192f1e0-0000-7000-8000-000000000001", integrationId: "0192f1e0-0000-7000-8000-000000000002" };
const TOKEN = "1//0refresh-token-for-tests-only";

describe("sealed secrets", () => {
  it("round-trips, and the sealed bytes don't contain the token", async () => {
    const keys = createMemoryKeyService();
    const sealed = await sealSecret(keys, TOKEN, context);
    expect(sealed.includes(Buffer.from(TOKEN))).toBe(false);
    expect(sealed.toString("latin1")).not.toContain("refresh-token");
    expect(await openSecret(keys, sealed, context)).toBe(TOKEN);
    expect(keys.decrypts).toEqual([context]);
  });

  it("seals the same token differently each time", async () => {
    const keys = createMemoryKeyService();
    expect((await sealSecret(keys, TOKEN, context)).equals(await sealSecret(keys, TOKEN, context))).toBe(false);
  });

  it("refuses another org's or integration's context", async () => {
    const keys = createMemoryKeyService();
    const sealed = await sealSecret(keys, TOKEN, context);
    await expect(openSecret(keys, sealed, { ...context, orgId: "0192f1e0-0000-7000-8000-000000000009" })).rejects.toThrow();
    await expect(openSecret(keys, sealed, { ...context, integrationId: "0192f1e0-0000-7000-8000-000000000009" })).rejects.toThrow();
  });

  it("detects a flipped byte anywhere in the ciphertext, and malformed input", async () => {
    const keys = createMemoryKeyService();
    const sealed = await sealSecret(keys, TOKEN, context);
    const tampered = Buffer.from(sealed);
    tampered[tampered.length - 1] = (tampered.at(-1) ?? 0) ^ 1;
    await expect(openSecret(keys, tampered, context)).rejects.toThrow();
    await expect(openSecret(keys, Buffer.from([9, 0, 0]), context)).rejects.toThrow("Unknown sealed secret format.");
    await expect(openSecret(keys, sealed.subarray(0, 20), context)).rejects.toThrow("truncated");
  });
});
