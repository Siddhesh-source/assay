// @vitest-environment node
/// <reference types="vite/client" />
import { ACTIONS, type Role } from "@assay/auth";
import { describe, expect, it } from "vitest";
import { ROUTE_ACCESS, ROUTE_RECENT_AUTH, type RouteAccess } from "./define-route";

// Every /api/v1 route module, imported for real.
const modules = import.meta.glob<Record<string, unknown>>("../../app/api/v1/**/route.ts", { eager: true });
const HTTP_METHODS = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"];
const MUTATING = new Set(["POST", "PUT", "PATCH", "DELETE"]);

const handlers = Object.entries(modules).flatMap(([file, mod]) =>
  Object.entries(mod)
    .filter(([name]) => HTTP_METHODS.includes(name))
    .map(([method, handler]) => ({ file: file.replace("../../app", ""), method, handler })),
);

describe("/api/v1 routes", () => {
  it("are found", () => {
    expect(Object.keys(modules).length).toBeGreaterThanOrEqual(6);
    expect(ACTIONS).toBeDefined();
  });

  it.each(handlers)("$method $file declares roles through defineRoute", ({ handler }) => {
    const access = (handler as { [ROUTE_ACCESS]?: RouteAccess })[ROUTE_ACCESS];
    if (access === "public") return; // pinned below
    expect(access === "signed-in" || (Array.isArray(access) && access.length > 0)).toBe(true);
  });

  it("open exactly one route to strangers", () => {
    const open = handlers.filter((h) => (h.handler as { [ROUTE_ACCESS]?: RouteAccess })[ROUTE_ACCESS] === "public");
    expect(open.map((h) => `${h.method} ${h.file}`)).toEqual([expect.stringMatching(/^POST .*trust\/\[slug\]\/requests/)]);
  });

  it("ask for a recent sign-in on exactly the routes that change who can get in", () => {
    const sensitive = handlers.filter((h) => (h.handler as { [ROUTE_RECENT_AUTH]?: boolean })[ROUTE_RECENT_AUTH]);
    expect(sensitive.map((h) => `${h.method} ${h.file}`).sort()).toEqual([
      "DELETE /api/v1/orgs/[org]/members/[userId]/route.ts",
      "PATCH /api/v1/orgs/[org]/members/[userId]/route.ts",
      "POST /api/v1/orgs/[org]/invites/route.ts",
    ]);
  });

  it.each(handlers.filter((h) => MUTATING.has(h.method)))("$method $file is closed to auditors", ({ handler }) => {
    const access = (handler as { [ROUTE_ACCESS]?: RouteAccess })[ROUTE_ACCESS];
    if (Array.isArray(access)) expect(access as readonly Role[]).not.toContain("auditor");
  });
});
