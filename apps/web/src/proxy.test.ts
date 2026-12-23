// @vitest-environment node
import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { API_CSP } from "./lib/security-headers";
import { config, proxy } from "./proxy";

const call = (path: string, headers: Record<string, string> = {}) => proxy(new NextRequest(`http://localhost${path}`, { headers }));
const csp = (response: Response) => response.headers.get("content-security-policy") ?? "";
/** What Next hands to the page: request headers the proxy overrode. */
const forwarded = (response: Response, name: string) => response.headers.get(`x-middleware-request-${name}`);

describe("proxy", () => {
  it("gives each page view its own nonce, and tells the page the same one", () => {
    const [a, b] = [call("/sign-in"), call("/sign-in")];
    expect(csp(a)).not.toBe(csp(b));
    expect(csp(a)).toContain(`'nonce-${forwarded(a, "x-nonce")}'`);
    expect(forwarded(a, "content-security-policy")).toBe(csp(a));
  });

  it("ignores a nonce or policy sent by the caller", () => {
    const response = call("/", { "x-nonce": "attacker", "content-security-policy": "script-src 'nonce-attacker' *" });
    expect(forwarded(response, "x-nonce")).not.toBe("attacker");
    expect(forwarded(response, "content-security-policy")).not.toContain("attacker");
    expect(csp(response)).not.toContain("attacker");
  });

  it("gives API responses the empty policy", () => {
    for (const path of ["/api/v1/orgs", "/api/auth/get-session", "/api/webhooks/github"]) expect(csp(call(path))).toBe(API_CSP);
  });

  it("doesn't mistake an org whose name starts with api for the API", () => {
    expect(csp(call("/api-company/overview"))).toContain("'strict-dynamic'");
  });

  it("covers every path except build assets", () => {
    const matcher = new RegExp(`^${config.matcher[0]}$`);
    for (const path of ["/", "/sign-in", "/acme/overview", "/trust/acme", "/api/v1/orgs", "/no/such/page"]) expect(path).toMatch(matcher);
    expect("/_next/static/chunks/a.js").not.toMatch(matcher);
  });
});
