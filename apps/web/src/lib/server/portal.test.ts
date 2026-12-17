// @vitest-environment node
import type { Role } from "@assay/auth";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { OrgContext } from "./session";

const session = vi.hoisted(() => ({ getSessionContext: vi.fn<(slug: string, next?: string) => Promise<OrgContext>>() }));
vi.mock("./session", () => session);
const auth = vi.hoisted(() => ({ recordAuditorRequest: vi.fn() }));
vi.mock("@assay/auth", () => auth);
const nav = vi.hoisted(() => ({ redirect: vi.fn((to: string) => { throw new Error(`redirect ${to}`); }) }));
vi.mock("next/navigation", () => nav);
const { getPortalContext } = await import("./portal");

const as = (role: Role): OrgContext => ({
  user: { id: "u1", email: "a@example.com", name: "A", avatarUrl: null },
  session: { id: "s1", createdAt: new Date(), expiresAt: new Date() },
  org: { id: "o1", name: "Acme", slug: "acme", createdAt: new Date() },
  role,
});

beforeEach(() => {
  auth.recordAuditorRequest.mockReset();
  session.getSessionContext.mockReset();
});

describe("getPortalContext", () => {
  it("records an auditor's page view with its query", async () => {
    session.getSessionContext.mockResolvedValue(as("auditor"));
    await getPortalContext("acme", "/evidence", { test: "AWS-05", criterion: ["CC6.1", "CC7.1"], r: undefined });
    expect(session.getSessionContext).toHaveBeenCalledWith("acme", "/audit/acme/evidence");
    expect(auth.recordAuditorRequest).toHaveBeenCalledWith("o1", "u1", { method: "GET", path: "/audit/acme/evidence", query: { test: "AWS-05", criterion: "CC6.1,CC7.1" } });
  });

  it("lets owners and admins preview without recording them", async () => {
    for (const role of ["owner", "admin"] as const) {
      session.getSessionContext.mockResolvedValue(as(role));
      expect((await getPortalContext("acme", "")).role).toBe(role);
    }
    expect(auth.recordAuditorRequest).not.toHaveBeenCalled();
  });

  it("sends engineers back to the app", async () => {
    session.getSessionContext.mockResolvedValue(as("engineer"));
    await expect(getPortalContext("acme", "")).rejects.toThrow("redirect /acme");
  });
});
