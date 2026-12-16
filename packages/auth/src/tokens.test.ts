import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { createInviteToken, hashInviteToken, INVITE_TOKEN_BYTES, tokenHashesMatch } from "./tokens";

describe("invite tokens", () => {
  it("are 32 random bytes, base64url encoded", () => {
    const { token } = createInviteToken();
    expect(INVITE_TOKEN_BYTES).toBe(32);
    expect(Buffer.from(token, "base64url")).toHaveLength(32);
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it("never repeat", () => {
    const tokens = new Set(Array.from({ length: 1000 }, () => createInviteToken().token));
    expect(tokens.size).toBe(1000);
  });

  it("store only the sha256 of the token bytes", () => {
    const { token, hash } = createInviteToken();
    expect(hash).toEqual(createHash("sha256").update(Buffer.from(token, "base64url")).digest());
    expect(hash.toString("base64url")).not.toContain(token);
    expect(hashInviteToken(token)).toEqual(hash);
  });

  it("reject malformed tokens", () => {
    expect(hashInviteToken("")).toBeNull();
    expect(hashInviteToken("short")).toBeNull();
    expect(hashInviteToken(`${createInviteToken().token}x`)).toBeNull();
    expect(hashInviteToken("!".repeat(43))).toBeNull();
  });

  it("compare hashes in constant time", () => {
    const a = createInviteToken().hash;
    expect(tokenHashesMatch(a, Buffer.from(a))).toBe(true);
    expect(tokenHashesMatch(a, createInviteToken().hash)).toBe(false);
    expect(tokenHashesMatch(a, a.subarray(0, 16))).toBe(false);
    const source = readFileSync(fileURLToPath(new URL("./tokens.ts", import.meta.url)), "utf8");
    expect(source).toContain("timingSafeEqual(a, b)");
  });
});
