import { describe, expect, it } from "vitest";
import { API_CSP, createNonce, FIXED_HEADERS, pageCsp } from "./security-headers";

/** "script-src 'self' 'x'" → { "script-src": ["'self'", "'x'"] } */
const parse = (csp: string) => Object.fromEntries(csp.split("; ").map((d) => [d.split(" ")[0] ?? "", d.split(" ").slice(1)]));
const page = (options: Partial<Parameters<typeof pageCsp>[0]> = {}) => parse(pageCsp({ nonce: "abc", dev: false, https: true, ...options }));

describe("fixed headers", () => {
  it.each([
    ["Strict-Transport-Security", "max-age=63072000; includeSubDomains; preload"],
    ["X-Content-Type-Options", "nosniff"],
    ["Referrer-Policy", "strict-origin-when-cross-origin"],
  ])("%s is what the TDD asks for", (key, value) => {
    expect(FIXED_HEADERS.find((h) => h.key === key)?.value).toBe(value);
  });

  it("deny the camera, microphone and location", () => {
    const policy = FIXED_HEADERS.find((h) => h.key === "Permissions-Policy")?.value;
    for (const feature of ["camera", "microphone", "geolocation"]) expect(policy).toContain(`${feature}=()`);
  });
});

describe("page CSP", () => {
  it("runs only scripts carrying this response's nonce", () => {
    expect(page()["script-src"]).toEqual(["'self'", "'nonce-abc'", "'strict-dynamic'"]);
    expect(page()["script-src-attr"]).toEqual(["'none'"]);
  });

  it("allows inline style attributes but no unlabelled <style>", () => {
    expect(page()["style-src"]).toEqual(["'self'", "'nonce-abc'"]);
    const unsafe = Object.entries(page()).filter(([, sources]) => sources.some((s) => s.startsWith("'unsafe-")));
    expect(unsafe).toEqual([["style-src-attr", ["'unsafe-inline'"]]]);
  });

  it("names no other host, and no wildcard or bare scheme that could load code", () => {
    for (const [directive, sources] of Object.entries(page())) {
      const plain = sources.filter((s) => !s.startsWith("'"));
      expect(plain, directive).toEqual(directive === "img-src" ? ["data:", "blob:"] : []);
    }
  });

  it("can't be framed, rebased, or made to post elsewhere", () => {
    expect(page()).toMatchObject({ "frame-ancestors": ["'none'"], "base-uri": ["'none'"], "form-action": ["'self'"], "object-src": ["'none'"] });
  });

  it("allows eval in development only, and upgrades requests on https only", () => {
    expect(page({ dev: true })["script-src"]).toContain("'unsafe-eval'");
    expect(page()).toHaveProperty("upgrade-insecure-requests");
    expect(page({ https: false })).not.toHaveProperty("upgrade-insecure-requests");
  });
});

it("API responses may load nothing at all", () => {
  expect(parse(API_CSP)).toMatchObject({ "default-src": ["'none'"], "frame-ancestors": ["'none'"] });
});

it("nonces are 128 bits and don't repeat", () => {
  const nonces = Array.from({ length: 1000 }, createNonce);
  expect(new Set(nonces).size).toBe(1000);
  for (const n of nonces) expect(n).toMatch(/^[A-Za-z0-9+/]{22}==$/);
});
