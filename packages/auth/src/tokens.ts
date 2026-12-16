import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

export const INVITE_TOKEN_BYTES = 32;

/** 32 random bytes, base64url in the link; only the sha256 is stored. */
export function createInviteToken(): { token: string; hash: Buffer } {
  const token = randomBytes(INVITE_TOKEN_BYTES).toString("base64url");
  const hash = hashInviteToken(token);
  if (!hash) throw new Error("unreachable: fresh token failed to hash");
  return { token, hash };
}

/** sha256 of the token bytes, or null if the token is not 32 base64url bytes. */
export function hashInviteToken(token: string): Buffer | null {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const bytes = Buffer.from(token, "base64url");
  if (bytes.length !== INVITE_TOKEN_BYTES) return null;
  return createHash("sha256").update(bytes).digest();
}

/** Constant-time comparison of two token hashes. */
export function tokenHashesMatch(a: Buffer, b: Buffer): boolean {
  return a.length === b.length && timingSafeEqual(a, b);
}
