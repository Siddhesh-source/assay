import type { Fetch } from "../github/client";

/** Read-only scopes (TDD): users and their 2SV state, and the login audit log. */
export const GOOGLE_SCOPES = ["https://www.googleapis.com/auth/admin.directory.user.readonly", "https://www.googleapis.com/auth/admin.reports.audit.readonly"];

export type GoogleClient = { clientId: string; clientSecret: string; redirectUri: string };

/** The refresh token was revoked or expired: the customer has to reconnect. Not retryable. */
export class GoogleGrantRevokedError extends Error {
  constructor() {
    super("Google no longer accepts Assay's access; reconnect Google Workspace.");
    this.name = "GoogleGrantRevokedError";
  }
}

/** Consent screen URL: offline access for a refresh token, and always ask so we always get one. */
export function googleConsentUrl(client: GoogleClient, state: string): string {
  const params = new URLSearchParams({
    client_id: client.clientId,
    redirect_uri: client.redirectUri,
    response_type: "code",
    scope: GOOGLE_SCOPES.join(" "),
    access_type: "offline",
    prompt: "consent",
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params}`;
}

async function token(fetchFn: Fetch, form: Record<string, string>) {
  const res = await fetchFn("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body: new URLSearchParams(form).toString(),
  });
  const body = (await res.json()) as { access_token?: string; refresh_token?: string; scope?: string; error?: string };
  if (body.error === "invalid_grant") throw new GoogleGrantRevokedError();
  if (!res.ok || !body.access_token) throw new Error(`Google's token endpoint refused the request (${body.error ?? res.status}).`);
  return body;
}

/** Code from the consent redirect to tokens. Refuses a grant missing any of our scopes. */
export async function exchangeGoogleCode(fetchFn: Fetch, client: GoogleClient, code: string): Promise<{ accessToken: string; refreshToken: string }> {
  const body = await token(fetchFn, { code, client_id: client.clientId, client_secret: client.clientSecret, redirect_uri: client.redirectUri, grant_type: "authorization_code" });
  const granted = new Set((body.scope ?? "").split(" "));
  const missing = GOOGLE_SCOPES.filter((s) => !granted.has(s));
  if (missing.length > 0) throw new Error("Google Workspace was connected without all the read-only permissions Assay needs. Connect again and allow them all.");
  if (!body.refresh_token || !body.access_token) throw new Error("Google returned no refresh token.");
  return { accessToken: body.access_token, refreshToken: body.refresh_token };
}

/** A fresh one-hour access token from the stored refresh token. */
export async function refreshGoogleToken(fetchFn: Fetch, client: Omit<GoogleClient, "redirectUri">, refreshToken: string): Promise<string> {
  const body = await token(fetchFn, { refresh_token: refreshToken, client_id: client.clientId, client_secret: client.clientSecret, grant_type: "refresh_token" });
  return body.access_token ?? "";
}
