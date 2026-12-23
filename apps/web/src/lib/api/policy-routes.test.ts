// @vitest-environment node
import type * as AuthModule from "@assay/auth";
import { can, ROLES, type Action, type Role } from "@assay/auth";
import type { PolicyDetail } from "@assay/views";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { OrgLookup, SignedIn } from "../server/session";

const session = vi.hoisted(() => ({
  readSession: vi.fn<(h: Headers) => Promise<SignedIn | null>>(),
  resolveOrgContext: vi.fn<(h: Headers, slug: string) => Promise<OrgLookup>>(),
}));
vi.mock("../server/session", () => session);
const views = vi.hoisted(() => ({ getPolicy: vi.fn<(orgId: string, key: string, version?: number) => Promise<PolicyDetail | null>>(), listPolicies: vi.fn(), getProfile: vi.fn() }));
vi.mock("@assay/views", () => views);
vi.mock("@assay/auth", async (original) => ({ ...(await original<typeof AuthModule>()), recordAuditorRequest: vi.fn() }));

const approve = await import("../../app/api/v1/orgs/[org]/policies/[key]/approve/route");
const detail = await import("../../app/api/v1/orgs/[org]/policies/[key]/route");
const documents = await import("../../app/api/v1/orgs/[org]/documents/route");
const list = await import("../../app/api/v1/orgs/[org]/policies/route");
const profile = await import("../../app/api/v1/orgs/[org]/profile/route");
const versions = await import("../../app/api/v1/orgs/[org]/policies/[key]/versions/route");
const accept = await import("../../app/api/v1/orgs/[org]/policies/[key]/accept/route");
const answer = await import("../../app/api/v1/orgs/[org]/questionnaires/[id]/answers/[answerId]/route");
const exported = await import("../../app/api/v1/orgs/[org]/questionnaires/[id]/export/route");
const resume = await import("../../app/api/v1/orgs/[org]/questionnaires/[id]/resume/route");
const { ROUTE_ACCESS } = await import("./define-route");

const rolesOf = (handler: unknown): readonly Role[] => (handler as Record<symbol, readonly Role[]>)[ROUTE_ACCESS] ?? [];
const allowed = (action: Action) => ROLES.filter((r) => can(r, action));

const signedIn: SignedIn = { user: { id: "u1", email: "a@example.com", name: "A", avatarUrl: null }, session: { id: "s1", createdAt: new Date(), expiresAt: new Date() } };
const as = (role: Role): OrgLookup => ({ status: "ok", ctx: { ...signedIn, org: { id: "o1", name: "Acme", slug: "acme", createdAt: new Date() }, role } });
const version = (v: number, status: "draft" | "approved") => ({ id: `d${v}`, version: v, status, author: "agent" as const, createdAt: "", createdBy: null, approvedAt: null, approvedBy: null });
const policy = (current: number): PolicyDetail => ({
  template: { key: "encryption", title: "Encryption", purpose: "", criteria: [], outline: [], tests: [] },
  versions: [version(3, "draft"), version(2, "approved"), version(1, "draft")],
  approvedVersion: 2,
  current: { ...version(current, current === 2 ? "approved" : "draft"), sections: [], citations: [], openQuestions: [], error: null },
});
const get = (query = "") => detail.GET(new Request(`http://localhost/api/v1/orgs/acme/policies/encryption${query}`), { params: Promise.resolve({ org: "acme", key: "encryption" }) });

beforeEach(() => {
  session.readSession.mockResolvedValue(signedIn);
  views.getPolicy.mockReset().mockImplementation(async (_o, _k, v) => policy(v ?? 3));
});

describe("policy routes", () => {
  it.each([
    ["POST documents", documents.POST, "document:create"],
    ["POST versions", versions.POST, "document:create"],
    ["POST approve", approve.POST, "document:approve"],
    ["POST accept", accept.POST, "policy:accept"],
    ["GET policies", list.GET, "document:read"],
    ["GET policies/:key", detail.GET, "document:read"],
    ["PUT profile", profile.PUT, "org:update"],
    ["POST questionnaire answer", answer.POST, "document:approve"],
    ["POST questionnaire resume", resume.POST, "document:create"],
  ] as const)("%s follows the permission map", (_name, handler, action) => {
    expect([...rolesOf(handler)].sort()).toEqual(allowed(action).sort());
  });

  it("exports questionnaires for the team, not for auditors", () => {
    expect([...rolesOf(exported.GET)].sort()).toEqual(["admin", "engineer", "owner"]);
  });

  it("gives members the latest version and full history", async () => {
    session.resolveOrgContext.mockResolvedValue(as("engineer"));
    const body = (await (await get()).json()) as PolicyDetail;
    expect(body.current?.version).toBe(3);
    expect(body.versions).toHaveLength(3);
  });

  it("gives auditors the approved version only, and nothing that isn't approved", async () => {
    session.resolveOrgContext.mockResolvedValue(as("auditor"));
    const body = (await (await get()).json()) as PolicyDetail;
    expect(body.current?.version).toBe(2);
    expect(body.versions.map((v) => v.version)).toEqual([2]);
    expect((await get("?version=3")).status).toBe(404);
    views.getPolicy.mockImplementation(async () => ({ ...policy(1), approvedVersion: null }));
    expect((await get()).status).toBe(404);
  });
});
