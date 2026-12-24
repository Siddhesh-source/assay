import { createVerify, generateKeyPairSync } from "node:crypto";
import { describe, expect, it } from "vitest";
import { appJwt, getInstallation, GitHubRateLimitedError, installationToken, type Fetch } from "./client";
import { snapshotGitHub } from "./snapshot";

type Route = { status?: number; body?: unknown; headers?: Record<string, string> };

/** Serves scripted responses by method and URL (query included); unknown URLs are a test bug. */
function fakeGitHub(routes: Record<string, Route>) {
  const calls: { url: string; auth: string | null }[] = [];
  const fetchFn: Fetch = async (input, init) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    calls.push({ url, auth: new Headers(init?.headers).get("authorization") });
    const route = routes[`${method} ${url.replace("https://api.github.com", "")}`];
    if (!route) throw new Error(`unexpected ${method} ${url}`);
    const status = route.status ?? 200;
    return new Response(status === 204 ? null : JSON.stringify(route.body ?? null), { status, headers: route.headers });
  };
  return { fetchFn, calls };
}

const now = new Date("2026-12-17T08:00:00Z");
const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000).toISOString();
const repo = (name: string, extra: object = {}) => ({ full_name: `acme/${name}`, archived: false, private: true, default_branch: "main", ...extra });

const routes: Record<string, Route> = {
  "GET /orgs/acme": { body: { two_factor_requirement_enabled: false } },
  "GET /orgs/acme/members?filter=2fa_disabled&per_page=100": { body: [{ login: "zed" }, { login: "amy" }] },
  "GET /installation/repositories?per_page=100": {
    body: { repositories: [repo("web")] },
    headers: { link: '<https://api.github.com/installation/repositories?per_page=100&page=2>; rel="next"' },
  },
  "GET /installation/repositories?per_page=100&page=2": { body: { repositories: [repo("api")] } },
  // The real list has no security_and_analysis; only each repository's own page does.
  "GET /repos/acme/api": { status: 403, body: { message: "Resource not accessible by integration" } },
  "GET /repos/acme/web": { body: repo("web", { security_and_analysis: { secret_scanning: { status: "enabled" } } }) },
  // api: no protection, rulesets block force pushes and need 2 approvals; alerts refused.
  "GET /repos/acme/api/branches/main/protection": { status: 404, body: { message: "Branch not protected" } },
  "GET /repos/acme/api/rules/branches/main?per_page=100": { body: [{ type: "non_fast_forward" }, { type: "pull_request", parameters: { required_approving_review_count: 2 } }] },
  "GET /repos/acme/api/vulnerability-alerts": { status: 403, body: { message: "Resource not accessible by integration" } },
  "GET /repos/acme/api/pulls?state=closed&sort=updated&direction=desc&per_page=100": { body: [] },
  // web: classic protection, alerts on with one critical, two merged PRs plus one closed unmerged and one too old.
  "GET /repos/acme/web/branches/main/protection": { body: { required_pull_request_reviews: { required_approving_review_count: 1 }, allow_force_pushes: { enabled: true } } },
  "GET /repos/acme/web/rules/branches/main?per_page=100": { body: [] },
  "GET /repos/acme/web/vulnerability-alerts": { status: 204 },
  "GET /repos/acme/web/dependabot/alerts?state=open&severity=critical&per_page=100": { body: [{ number: 7, created_at: daysAgo(40) }] },
  "GET /repos/acme/web/pulls?state=closed&sort=updated&direction=desc&per_page=100": {
    body: [
      { number: 12, user: { login: "amy" }, merged_at: daysAgo(1), updated_at: daysAgo(1) },
      { number: 11, user: { login: "bo" }, merged_at: null, updated_at: daysAgo(2) },
      { number: 10, user: { login: "bo" }, merged_at: daysAgo(3), updated_at: daysAgo(3) },
      { number: 3, user: { login: "bo" }, merged_at: daysAgo(120), updated_at: daysAgo(120) },
    ],
  },
  "GET /repos/acme/web/pulls/12/reviews?per_page=100": { body: [{ state: "APPROVED", user: { login: "bo" } }, { state: "COMMENTED", user: { login: "cy" } }] },
  "GET /repos/acme/web/pulls/10/reviews?per_page=100": { body: [{ state: "APPROVED", user: { login: "bo" } }] },
};

describe("snapshotGitHub", () => {
  it("reads the org and every repo across pages, recording what GitHub refused", async () => {
    const { fetchFn, calls } = fakeGitHub(routes);
    const snap = await snapshotGitHub({ fetch: fetchFn, token: "ghs_test", account: { login: "acme", type: "Organization" }, now });

    expect(snap.org).toEqual({ twoFactorRequired: false, membersWithout2fa: ["amy", "zed"] });
    expect(snap.repos.map((r) => r.fullName)).toEqual(["acme/api", "acme/web"]);
    const [api, web] = snap.repos;
    expect(api).toMatchObject({ protection: null, rules: { requiredApprovals: 2, blocksForcePushes: true }, dependabotAlerts: null, openCriticalAlerts: null, secretScanning: null });
    expect(web).toMatchObject({
      protection: { requiredApprovals: 1, allowsForcePushes: true },
      rules: { requiredApprovals: null, blocksForcePushes: false },
      dependabotAlerts: true,
      openCriticalAlerts: [{ number: 7, createdAt: daysAgo(40) }],
      secretScanning: "enabled",
    });
    // Unmerged and out-of-window PRs are left out; reviews are read only for the merged ones.
    expect(web?.mergedPulls).toEqual({
      since: daysAgo(90),
      truncated: false,
      items: [
        { number: 12, author: "amy", mergedAt: daysAgo(1), approvedBy: ["bo"] },
        { number: 10, author: "bo", mergedAt: daysAgo(3), approvedBy: ["bo"] },
      ],
    });
    expect(snap.unreadable).toEqual([
      { scope: "acme/api:vulnerability-alerts", status: 403 },
      { scope: "acme/api:settings", status: 403 },
    ]);
    expect(calls.some((c) => c.url.includes("/pulls/3/"))).toBe(false);
    expect(calls.every((c) => c.auth === "Bearer ghs_test")).toBe(true);
    expect(JSON.stringify(snap)).not.toContain("ghs_test");
  });

  it("skips org checks for a personal account", async () => {
    const { fetchFn } = fakeGitHub({ "GET /installation/repositories?per_page=100": { body: { repositories: [] } } });
    const snap = await snapshotGitHub({ fetch: fetchFn, token: "t", account: { login: "amy", type: "User" }, now });
    expect(snap).toMatchObject({ org: null, repos: [], unreadable: [] });
  });

  it("records an org that hides its 2FA data, rather than failing the sync", async () => {
    const { fetchFn } = fakeGitHub({
      "GET /orgs/acme": { body: {} },
      "GET /orgs/acme/members?filter=2fa_disabled&per_page=100": { status: 422, body: { message: "Only owners can use this filter." } },
      "GET /installation/repositories?per_page=100": { body: { repositories: [] } },
    });
    const snap = await snapshotGitHub({ fetch: fetchFn, token: "t", account: { login: "acme", type: "Organization" }, now });
    expect(snap.org).toEqual({ twoFactorRequired: null, membersWithout2fa: null });
    expect(snap.unreadable).toEqual([{ scope: "org:members-2fa", status: 422 }]);
  });

  it("keeps reading when a free plan refuses a private repository's branch rules", async () => {
    const refusal = { status: 403, body: { message: "Upgrade to GitHub Pro or make this repository public to enable this feature." } };
    const { fetchFn } = fakeGitHub({
      ...routes,
      "GET /repos/acme/web/branches/main/protection": refusal,
      "GET /repos/acme/web/rules/branches/main?per_page=100": refusal,
    });
    const snap = await snapshotGitHub({ fetch: fetchFn, token: "t", account: { login: "acme", type: "Organization" }, now });
    expect(snap.repos[1]).toMatchObject({ protection: null, rules: { requiredApprovals: null, blocksForcePushes: false }, dependabotAlerts: true });
    expect(snap.unreadable).toContainEqual({ scope: "acme/web:protection", status: 403 });
    expect(snap.unreadable).toContainEqual({ scope: "acme/web:rules", status: 403 });
  });

  it("throws a retryable error when rate-limited", async () => {
    const { fetchFn } = fakeGitHub({ "GET /orgs/acme": { status: 403, headers: { "x-ratelimit-remaining": "0" } } });
    await expect(snapshotGitHub({ fetch: fetchFn, token: "t", account: { login: "acme", type: "Organization" }, now })).rejects.toBeInstanceOf(GitHubRateLimitedError);
  });
});

describe("GitHub App auth", () => {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } });

  it("signs an RS256 JWT for the app, backdated a minute and valid ten", () => {
    const [header = "", claims = "", signature = ""] = appJwt("Iv1.abc", privateKey, now).split(".");
    expect(JSON.parse(Buffer.from(header, "base64url").toString())).toEqual({ alg: "RS256", typ: "JWT" });
    const iat = now.getTime() / 1000 - 60;
    expect(JSON.parse(Buffer.from(claims, "base64url").toString())).toEqual({ iat, exp: iat + 600, iss: "Iv1.abc" });
    expect(createVerify("RSA-SHA256").update(`${header}.${claims}`).verify(publicKey, signature, "base64url")).toBe(true);
  });

  it("looks up an installation and mints its token", async () => {
    const { fetchFn, calls } = fakeGitHub({
      "GET /app/installations/42": { body: { id: 42, account: { login: "acme", type: "Organization" } } },
      "GET /app/installations/43": { status: 404 },
      "POST /app/installations/42/access_tokens": { status: 201, body: { token: "ghs_minted", expires_at: "2026-12-17T09:00:00Z" } },
    });
    expect(await getInstallation(fetchFn, "jwt", 42)).toEqual({ id: 42, account: { login: "acme", type: "Organization" } });
    expect(await getInstallation(fetchFn, "jwt", 43)).toBeNull();
    expect(await installationToken(fetchFn, "jwt", 42)).toBe("ghs_minted");
    expect(calls.every((c) => c.auth === "Bearer jwt")).toBe(true);
  });
});
