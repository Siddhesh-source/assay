import { paginate, type Fetch } from "./client";

/**
 * User authorization during installation: GitHub sends a code with the install callback. The
 * user's token shows which installations that person can actually access, so a callback can't be
 * replayed with somebody else's installation id. The token is used once and dropped.
 */
export async function exchangeUserCode(fetchFn: Fetch, input: { clientId: string; clientSecret: string; code: string }): Promise<string> {
  const res = await fetchFn("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: { accept: "application/json", "content-type": "application/json", "user-agent": "assay" },
    body: JSON.stringify({ client_id: input.clientId, client_secret: input.clientSecret, code: input.code }),
  });
  const body = (await res.json()) as { access_token?: string; error?: string };
  if (!res.ok || !body.access_token) throw new Error(`GitHub refused the authorization code (${body.error ?? res.status}).`);
  return body.access_token;
}

export type UserInstallation = { id: number; account: { login: string; type: "Organization" | "User" } };

export async function userInstallations(fetchFn: Fetch, userToken: string): Promise<UserInstallation[]> {
  return paginate(fetchFn, userToken, "/user/installations?per_page=100", (b) =>
    (b as { installations: { id: number; account: { login: string; type: string } }[] }).installations.map((i) => ({
      id: i.id,
      account: { login: i.account.login, type: i.account.type === "Organization" ? ("Organization" as const) : ("User" as const) },
    })),
  );
}
