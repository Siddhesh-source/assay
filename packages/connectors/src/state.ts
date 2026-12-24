import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";

/**
 * Signed, expiring state for a third-party redirect (GitHub install, Google consent). It ties the
 * callback to the org and user that started it; the callback still checks the session matches.
 */
const State = z.object({ purpose: z.string(), orgId: z.uuid(), slug: z.string(), userId: z.string(), exp: z.number().int(), nonce: z.string(), /** Where to come back to; the integrations page when absent. */ from: z.enum(["setup"]).optional() });
export type ConnectState = z.infer<typeof State>;

const TTL_MS = 15 * 60_000;
const keyFor = (secret: string, purpose: string) => createHash("sha256").update(`assay:connect-state:${purpose}:${secret}`).digest();

export function signState(secret: string, input: Omit<ConnectState, "exp" | "nonce">, now: Date): string {
  const body = Buffer.from(JSON.stringify({ ...input, exp: now.getTime() + TTL_MS, nonce: randomBytes(12).toString("base64url") })).toString("base64url");
  return `${body}.${createHmac("sha256", keyFor(secret, input.purpose)).update(body).digest("base64url")}`;
}

/** The state if its signature, purpose and expiry check out; otherwise null. */
export function readState(secret: string, purpose: string, token: string, now: Date): ConnectState | null {
  const [body = "", mac = ""] = token.split(".");
  const expected = createHmac("sha256", keyFor(secret, purpose)).update(body).digest();
  const given = Buffer.from(mac, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  const parsed = State.safeParse(JSON.parse(Buffer.from(body, "base64url").toString("utf8")));
  if (!parsed.success || parsed.data.purpose !== purpose || parsed.data.exp < now.getTime()) return null;
  return parsed.data;
}
