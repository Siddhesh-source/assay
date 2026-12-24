// @vitest-environment node
import type * as AuthModule from "@assay/auth";
import { AppError, type Role } from "@assay/auth";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import type { OrgLookup, SignedIn } from "../server/session";
import { CSRF_HEADER, defineRoute, ROUTE_ACCESS } from "./define-route";

const session = vi.hoisted(() => ({
  readSession: vi.fn<(h: Headers) => Promise<SignedIn | null>>(),
  resolveOrgContext: vi.fn<(h: Headers, slug: string) => Promise<OrgLookup>>(),
}));
vi.mock("../server/session", () => ({
  ...session,
  requireRecentAuth: (c: SignedIn) => {
    if (Date.now() - c.session.createdAt.getTime() > 600_000) throw new AppError("reauth_required", "Sign in again.");
  },
}));
const trail = vi.hoisted(() => ({ recordAuditorRequest: vi.fn<(orgId: string, userId: string, request: { method: string; path: string; query?: Record<string, string> }) => Promise<void>>() }));
vi.mock("@assay/auth", async (original) => ({ ...(await original<typeof AuthModule>()), recordAuditorRequest: trail.recordAuditorRequest }));

const signedIn: SignedIn = {
  user: { id: "u1", email: "ada@example.com", name: "Ada", avatarUrl: null },
  session: { id: "s1", createdAt: new Date(), expiresAt: new Date() },
};
const org = { id: "o1", name: "Acme", slug: "acme", createdAt: new Date() };
const asMember = (role: Role): OrgLookup => ({ status: "ok", ctx: { ...signedIn, org, role } });

const ctx = (params: Record<string, string> = { org: "acme" }) => ({ params: Promise.resolve(params) });
const get = (path = "/api/v1/orgs/acme/things") => new Request(`http://localhost${path}`);
const post = (body: unknown, headers: Record<string, string> = { [CSRF_HEADER]: "1" }) =>
  new Request("http://localhost/api/v1/orgs/acme/things", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

const readRoute = defineRoute(
  { input: z.object({}), roles: ["owner", "admin", "engineer", "auditor"] },
  async ({ ctx: c }) => ({ org: c.org.slug, role: c.role }),
);
const inviteRoute = defineRoute(
  { input: z.object({ email: z.email() }), roles: ["owner", "admin"] },
  async ({ input }) => ({ invited: input.email }),
);

async function errorOf(response: Response) {
  const body = (await response.json()) as { error: { code: string; message: string; requestId: string } };
  return { status: response.status, ...body.error };
}

beforeEach(() => {
  session.readSession.mockReset().mockResolvedValue(signedIn);
  session.resolveOrgContext.mockReset().mockResolvedValue(asMember("owner"));
  trail.recordAuditorRequest.mockReset().mockResolvedValue(undefined);
});

describe("defineRoute declaration", () => {
  it("records the declared roles on the handler", () => {
    expect(inviteRoute[ROUTE_ACCESS]).toEqual(["owner", "admin"]);
  });

  it("does not compile, and throws, without a roles list", () => {
    expect(() =>
      // @ts-expect-error roles is required
      defineRoute({ input: z.object({}) }, async () => null),
    ).toThrow(/roles/);
    expect(() =>
      // @ts-expect-error an empty list is not a roles list
      defineRoute({ input: z.object({}), roles: [] }, async () => null),
    ).toThrow(/roles/);
    expect(() =>
      // @ts-expect-error unknown role
      defineRoute({ input: z.object({}), roles: ["superuser"] }, async () => null),
    ).toThrow(/roles/);
  });
});

describe("defineRoute requests", () => {
  it("returns the handler's JSON with a request id", async () => {
    const response = await readRoute(get(), ctx());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ org: "acme", role: "owner" });
    expect(response.headers.get("x-request-id")).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("answers 401 when signed out", async () => {
    session.resolveOrgContext.mockResolvedValue({ status: "unauthenticated" });
    expect(await errorOf(await readRoute(get(), ctx()))).toMatchObject({ status: 401, code: "unauthenticated" });
  });

  it("answers 404, not 403, for a non-member", async () => {
    session.resolveOrgContext.mockResolvedValue({ status: "not_found" });
    const error = await errorOf(await readRoute(get(), ctx()));
    expect(error).toMatchObject({ status: 404, code: "not_found", message: "Not found." });
    expect(error.requestId).toBeTruthy();
  });

  it("answers 403 when the role is not listed: an engineer cannot invite", async () => {
    session.resolveOrgContext.mockResolvedValue(asMember("engineer"));
    expect(await errorOf(await inviteRoute(post({ email: "x@example.com" }), ctx()))).toMatchObject({
      status: 403,
      code: "forbidden",
    });
  });

  it("puts every auditor request on the audit trail, and nobody else's", async () => {
    session.resolveOrgContext.mockResolvedValue(asMember("auditor"));
    expect((await readRoute(get("/api/v1/orgs/acme/things?from=2026-12-01"), ctx())).status).toBe(200);
    expect((await inviteRoute(post({ email: "x@example.com" }), ctx())).status).toBe(403);
    expect(trail.recordAuditorRequest.mock.calls).toEqual([
      ["o1", "u1", { method: "GET", path: "/api/v1/orgs/acme/things", query: { from: "2026-12-01" } }],
      ["o1", "u1", { method: "POST", path: "/api/v1/orgs/acme/things", query: {} }],
    ]);
    session.resolveOrgContext.mockResolvedValue(asMember("engineer"));
    await readRoute(get(), ctx());
    expect(trail.recordAuditorRequest).toHaveBeenCalledTimes(2);
  });

  it("answers 403 to an auditor on a write route", async () => {
    session.resolveOrgContext.mockResolvedValue(asMember("auditor"));
    expect((await inviteRoute(post({ email: "x@example.com" }), ctx())).status).toBe(403);
  });

  it("validates input with the TDD error format", async () => {
    const error = await errorOf(await inviteRoute(post({ email: "not-an-email" }), ctx()));
    expect(error).toMatchObject({ status: 400, code: "invalid_input" });
    expect(error.message).toContain("email");
  });

  it("rejects a body that is not JSON", async () => {
    expect(await errorOf(await inviteRoute(post("{oops"), ctx()))).toMatchObject({ status: 400, code: "invalid_input" });
  });

  it("rejects writes without the custom header", async () => {
    expect((await inviteRoute(post({ email: "x@example.com" }, {}), ctx())).status).toBe(403);
  });

  it("rejects cross-origin writes", async () => {
    const response = await inviteRoute(post({ email: "x@example.com" }, { [CSRF_HEADER]: "1", origin: "https://evil.example" }), ctx());
    expect(response.status).toBe(403);
  });

  it("hides unexpected errors behind a 500 with a request id", async () => {
    const boom = defineRoute({ input: z.object({}), roles: ["owner"] }, async () => {
      throw new Error("db password is hunter2");
    });
    vi.spyOn(console, "error").mockImplementation(() => {});
    const error = await errorOf(await boom(get(), ctx()));
    expect(error).toMatchObject({ status: 500, code: "internal" });
    expect(error.message).not.toContain("hunter2");
  });

  it("signed-in routes need a session but no org", async () => {
    const route = defineRoute({ input: z.object({}), roles: "signed-in" }, async ({ ctx: c }) => ({ id: c.user.id }));
    expect(await (await route(get(), ctx({}))).json()).toEqual({ id: "u1" });
    session.readSession.mockResolvedValue(null);
    expect((await route(get(), ctx({}))).status).toBe(401);
  });

  it("handles routes without dynamic segments, where Next passes no params", async () => {
    const route = defineRoute({ input: z.object({}), roles: "signed-in" }, async ({ params }) => ({ params }));
    const response = await route(get("/api/v1/orgs"), {});
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ params: {} });
  });

  it("answers 413 to a body over the route's limit, before the handler runs", async () => {
    const handler = vi.fn(async () => null);
    const input = z.object({ text: z.string() });
    const small = defineRoute({ input, roles: ["owner"] }, handler);
    const large = defineRoute({ input, roles: ["owner"], maxBytes: 1_000_000 }, handler);
    const body = { text: "x".repeat(300_000) };
    expect(await errorOf(await small(post(body), ctx()))).toMatchObject({ status: 413, code: "too_large" });
    expect(handler).not.toHaveBeenCalled();
    expect((await large(post(body), ctx())).status).toBe(200);
  });

  it("keeps answers, errors included, out of caches unless a route sets its own rule", async () => {
    expect((await readRoute(get(), ctx())).headers.get("cache-control")).toBe("no-store");
    expect((await inviteRoute(post("{oops"), ctx())).headers.get("cache-control")).toBe("no-store");
    const own = defineRoute({ input: z.object({}), roles: ["owner"] }, async () => new Response("x", { headers: { "cache-control": "private, max-age=5" } }));
    expect((await own(get(), ctx())).headers.get("cache-control")).toBe("private, max-age=5");
  });

  it("asks an old session to sign in again, but only where the route says so, and only after the role check", async () => {
    const handler = vi.fn(async () => null);
    const sensitive = defineRoute({ input: z.object({}), roles: ["owner"], recentAuth: true }, handler);
    const old = (role: Role): OrgLookup => ({ status: "ok", ctx: { ...signedIn, session: { ...signedIn.session, createdAt: new Date(Date.now() - 11 * 60_000) }, org, role } });
    session.resolveOrgContext.mockResolvedValue(old("owner"));
    expect(await errorOf(await sensitive(post({}), ctx()))).toMatchObject({ status: 401, code: "reauth_required" });
    expect(handler).not.toHaveBeenCalled();
    expect((await readRoute(get(), ctx())).status).toBe(200);
    session.resolveOrgContext.mockResolvedValue(old("engineer"));
    expect((await sensitive(post({}), ctx())).status).toBe(403);
    session.resolveOrgContext.mockResolvedValue(asMember("owner"));
    expect((await sensitive(post({}), ctx())).status).toBe(200);
  });
});
