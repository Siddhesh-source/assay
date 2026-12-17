import { createSign } from "node:crypto";

export type Fetch = typeof fetch;
const API = "https://api.github.com";

/** GitHub kept refusing for rate limits; the job retries later with backoff. */
export class GitHubRateLimitedError extends Error {
  readonly retryable = true;
  constructor(path: string) {
    super(`GitHub rate-limited ${path}; try again later.`);
    this.name = "GitHubRateLimitedError";
  }
}

/** Any other non-2xx we didn't expect. `status` lets callers treat 403/404 as answers. */
export class GitHubError extends Error {
  constructor(
    readonly status: number,
    path: string,
  ) {
    super(`GitHub returned ${status} for ${path}.`);
    this.name = "GitHubError";
  }
}

const b64url = (data: string | Buffer) => Buffer.from(data).toString("base64url");

/** RS256 app JWT, valid 9 minutes, backdated 60 s for clock drift (GitHub's own guidance). */
export function appJwt(appId: string, privateKeyPem: string, now: Date): string {
  const iat = Math.floor(now.getTime() / 1000) - 60;
  const body = `${b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }))}.${b64url(JSON.stringify({ iat, exp: iat + 600, iss: appId }))}`;
  return `${body}.${createSign("RSA-SHA256").update(body).sign(privateKeyPem, "base64url")}`;
}

export type GitHubResponse = { status: number; body: unknown; next: string | null };

/** One request. 2xx, 204 and the statuses in `answers` come back; everything else throws. */
export async function gh(fetchFn: Fetch, token: string, pathOrUrl: string, init: { method?: string; answers?: number[]; body?: unknown } = {}): Promise<GitHubResponse> {
  const url = pathOrUrl.startsWith("https://") ? pathOrUrl : `${API}${pathOrUrl}`;
  const headers: Record<string, string> = { accept: "application/vnd.github+json", authorization: `Bearer ${token}`, "x-github-api-version": "2022-11-28", "user-agent": "assay" };
  if (init.body !== undefined) headers["content-type"] = "application/json";
  const res = await fetchFn(url, { method: init.method ?? "GET", headers, body: init.body === undefined ? undefined : JSON.stringify(init.body) });
  const limited = res.status === 429 || (res.status === 403 && (res.headers.get("x-ratelimit-remaining") === "0" || res.headers.has("retry-after")));
  if (limited) throw new GitHubRateLimitedError(new URL(url).pathname);
  if (!res.ok && !(init.answers ?? []).includes(res.status)) throw new GitHubError(res.status, new URL(url).pathname);
  const text = res.status === 204 ? "" : await res.text();
  const next = /<([^>]+)>;\s*rel="next"/.exec(res.headers.get("link") ?? "")?.[1] ?? null;
  return { status: res.status, body: text ? (JSON.parse(text) as unknown) : null, next };
}

/** Follows Link rel="next". `pick` extracts the items from each page; stop early with `until`. */
export async function paginate<T>(fetchFn: Fetch, token: string, path: string, pick: (body: unknown) => T[], until?: (item: T) => boolean): Promise<T[]> {
  const items: T[] = [];
  let next: string | null = path;
  while (next) {
    const page = await gh(fetchFn, token, next);
    for (const item of pick(page.body)) {
      if (until?.(item)) return items;
      items.push(item);
    }
    next = page.next;
  }
  return items;
}

export type Installation = { id: number; account: { login: string; type: "Organization" | "User" } };

/** The installation, as our app sees it; null if it doesn't exist or isn't ours. */
export async function getInstallation(fetchFn: Fetch, jwt: string, installationId: number): Promise<Installation | null> {
  const res = await gh(fetchFn, jwt, `/app/installations/${installationId}`, { answers: [404] });
  if (res.status === 404) return null;
  const body = res.body as { id: number; account: { login: string; type: string } };
  return { id: body.id, account: { login: body.account.login, type: body.account.type === "Organization" ? "Organization" : "User" } };
}

/** A one-hour installation token. Never logged or stored. */
export async function installationToken(fetchFn: Fetch, jwt: string, installationId: number): Promise<string> {
  const res = await gh(fetchFn, jwt, `/app/installations/${installationId}/access_tokens`, { method: "POST" });
  const token = (res.body as { token?: string } | null)?.token;
  if (!token) throw new Error("GitHub returned no installation token.");
  return token;
}
