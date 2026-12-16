import { sessions, users, verifications } from "@assay/db";
import { startTestDatabase, type TestDatabase } from "@assay/db/testing";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { memoryTransport } from "./email";
import { SESSION_IDLE_SECONDS } from "./session-policy";
import { createAuth, type Auth } from "./server";

const BASE = "http://localhost:3000";
let testDb: TestDatabase;
let auth: Auth;
let closeAuth: () => Promise<void>;
const mail = memoryTransport();

beforeAll(async () => {
  testDb = await startTestDatabase();
  ({ auth, close: closeAuth } = createAuth({ databaseUrl: testDb.appUrl, baseURL: BASE, secret: "x".repeat(40), email: mail }));
});
afterAll(async () => {
  await closeAuth?.();
  await testDb?.stop();
});

async function signInWithMagicLink(email: string) {
  const send = await auth.handler(
    new Request(`${BASE}/api/auth/sign-in/magic-link`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: BASE },
      body: JSON.stringify({ email, callbackURL: "/" }),
    }),
  );
  expect(send.status).toBe(200);
  const link = mail.sent.at(-1)?.link;
  if (!link) throw new Error("no magic link sent");
  const verify = await auth.handler(new Request(link, { headers: { origin: BASE } }));
  return { link, verify };
}

describe("Better Auth (magic link, database sessions)", () => {
  it("signs in, creating a lowercased user with a UUIDv7 id", async () => {
    const { verify } = await signInWithMagicLink("Ada.Lovelace@Example.com");
    expect([200, 302]).toContain(verify.status);

    const [user] = await testDb.db.select().from(users).where(eq(users.email, "ada.lovelace@example.com"));
    expect(user).toBeDefined();
    expect(user?.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(user?.emailVerified).toBe(true);
  });

  it("sets an HttpOnly, Secure, SameSite=Lax session cookie backed by a database row", async () => {
    const { verify } = await signInWithMagicLink("cookie@example.com");
    const cookie = verify.headers.getSetCookie().find((c) => c.includes("session_token"));
    expect(cookie).toBeDefined();
    expect(cookie).toMatch(/^__Secure-/);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/;\s*Secure/i);
    expect(cookie).toMatch(/SameSite=Lax/i);

    const [user] = await testDb.db.select().from(users).where(eq(users.email, "cookie@example.com"));
    const rows = await testDb.db.select().from(sessions).where(eq(sessions.userId, user?.id ?? ""));
    const [row] = rows;
    if (!row || !cookie) throw new Error("expected one session row and a cookie");
    expect(rows).toHaveLength(1);
    const ttl = (row.expiresAt.getTime() - row.createdAt.getTime()) / 1000;
    expect(Math.abs(ttl - SESSION_IDLE_SECONDS)).toBeLessThan(60);

    const session = await auth.api.getSession({ headers: new Headers({ cookie: cookie.split(";")[0] ?? "" }) });
    expect(session?.user.email).toBe("cookie@example.com");
  });

  it("stores the magic-link token hashed and accepts it only once", async () => {
    const { link } = await signInWithMagicLink("once@example.com");
    const token = new URL(link).searchParams.get("token") ?? "";
    expect(token).not.toBe("");
    const stored = await testDb.db.select().from(verifications);
    expect(JSON.stringify(stored)).not.toContain(token);

    const replay = await auth.handler(new Request(link, { headers: { origin: BASE } }));
    expect(replay.headers.getSetCookie().some((c) => c.includes("session_token="))).toBe(false);
  });
});
