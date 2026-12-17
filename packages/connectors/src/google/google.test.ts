import { describe, expect, it } from "vitest";
import { exchangeGoogleCode, GOOGLE_SCOPES, googleConsentUrl, GoogleGrantRevokedError, refreshGoogleToken } from "./oauth";
import { emailHash, googleCustomerId, snapshotGoogle } from "./snapshot";

const client = { clientId: "cid.apps.googleusercontent.com", clientSecret: "csecret", redirectUri: "https://assay.test/api/v1/integrations/google/callback" };
const ORG = "0192f1e0-0000-7000-8000-000000000001";
const now = new Date("2026-12-17T08:00:00Z");

/** Google's token endpoint: form posts in, JSON out. */
function tokenEndpoint(reply: (form: URLSearchParams) => { status?: number; body: unknown }) {
  const forms: URLSearchParams[] = [];
  const fetchFn: typeof fetch = async (input, init) => {
    expect(String(input)).toBe("https://oauth2.googleapis.com/token");
    const form = new URLSearchParams(String(init?.body));
    forms.push(form);
    const r = reply(form);
    return new Response(JSON.stringify(r.body), { status: r.status ?? 200 });
  };
  return { fetchFn, forms };
}

describe("Google OAuth", () => {
  it("asks for exactly our read-only scopes, offline, always with consent", () => {
    const url = new URL(googleConsentUrl(client, "state-1"));
    expect(`${url.origin}${url.pathname}`).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: client.clientId,
      redirect_uri: client.redirectUri,
      response_type: "code",
      scope: GOOGLE_SCOPES.join(" "),
      access_type: "offline",
      prompt: "consent",
      state: "state-1",
    });
    expect(GOOGLE_SCOPES.every((s) => s.endsWith(".readonly"))).toBe(true);
  });

  it("exchanges the code, and refuses a grant missing a scope", async () => {
    const full = tokenEndpoint(() => ({ body: { access_token: "ya29.a", refresh_token: "1//r", scope: GOOGLE_SCOPES.join(" ") } }));
    expect(await exchangeGoogleCode(full.fetchFn, client, "code-1")).toEqual({ accessToken: "ya29.a", refreshToken: "1//r" });
    expect(Object.fromEntries(full.forms[0] ?? [])).toMatchObject({ code: "code-1", grant_type: "authorization_code", redirect_uri: client.redirectUri });

    const partial = tokenEndpoint(() => ({ body: { access_token: "ya29.a", refresh_token: "1//r", scope: GOOGLE_SCOPES[0] } }));
    await expect(exchangeGoogleCode(partial.fetchFn, client, "code-1")).rejects.toThrow("allow them all");
  });

  it("refreshes, and reports a revoked grant as its own error", async () => {
    const ok = tokenEndpoint((form) => ({ body: { access_token: form.get("refresh_token") === "1//r" ? "ya29.fresh" : "" } }));
    expect(await refreshGoogleToken(ok.fetchFn, client, "1//r")).toBe("ya29.fresh");
    const revoked = tokenEndpoint(() => ({ status: 400, body: { error: "invalid_grant" } }));
    await expect(refreshGoogleToken(revoked.fetchFn, client, "1//r")).rejects.toBeInstanceOf(GoogleGrantRevokedError);
  });
});

describe("snapshotGoogle", () => {
  const user = (email: string, extra: object = {}) => ({ primaryEmail: email, creationTime: "2025-01-01T00:00:00.000Z", customerId: "C0abc", lastLoginTime: "2026-12-01T00:00:00.000Z", ...extra });
  const pages: Record<string, unknown> = {
    "": { users: [user("Amy@Acme.com", { isAdmin: true, isEnrolledIn2Sv: true, isEnforcedIn2Sv: true, aliases: ["amy.old@acme.com"] })], nextPageToken: "p2" },
    p2: { users: [user("bo@acme.com", { suspended: true }), user("new@acme.com", { lastLoginTime: "1970-01-01T00:00:00.000Z" })] },
  };
  const directory: typeof fetch = async (input, init) => {
    expect(new Headers(init?.headers).get("authorization")).toBe("Bearer ya29.a");
    const url = new URL(String(input));
    expect(url.searchParams.get("customer")).toBe("my_customer");
    if (url.searchParams.get("maxResults") === "1") return Response.json({ users: [user("amy@acme.com")] });
    return Response.json(pages[url.searchParams.get("pageToken") ?? ""]);
  };

  it("reads every user across pages, keeping addresses only as salted hashes", async () => {
    const snap = await snapshotGoogle({ fetch: directory, accessToken: "ya29.a", orgId: ORG, customerId: "C0abc", departed: null, now });
    expect(snap.users).toHaveLength(3);
    const amy = snap.users.find((u) => u.emailHashes[0] === emailHash(ORG, "amy@acme.com"));
    expect(amy).toMatchObject({ isAdmin: true, enrolledIn2Sv: true, enforcedIn2Sv: true, emailHashes: [emailHash(ORG, "amy@acme.com"), emailHash(ORG, "amy.old@acme.com")] });
    expect(snap.users.find((u) => u.emailHashes[0] === emailHash(ORG, "new@acme.com"))?.lastLoginAt).toBeNull();
    expect(snap.users.find((u) => u.emailHashes[0] === emailHash(ORG, "bo@acme.com"))?.suspended).toBe(true);
    const text = JSON.stringify(snap).toLowerCase();
    expect(text).not.toContain("acme.com");
    expect(text).not.toContain("ya29");
  });

  it("hashes differently per org, so two customers' lists can't be joined", () => {
    expect(emailHash(ORG, " Amy@Acme.com ")).toBe(emailHash(ORG, "amy@acme.com"));
    expect(emailHash(ORG, "amy@acme.com")).not.toBe(emailHash("0192f1e0-0000-7000-8000-000000000002", "amy@acme.com"));
  });

  it("finds the customer id from a one-user page", async () => {
    expect(await googleCustomerId(directory, "ya29.a")).toBe("C0abc");
  });
});
