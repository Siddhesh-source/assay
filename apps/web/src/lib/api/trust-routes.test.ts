// @vitest-environment node
import { can, ROLES, type Role } from "@assay/auth";
import type * as TrustModule from "@assay/trust";
import { beforeEach, describe, expect, it, vi } from "vitest";

const requestReport = vi.hoisted(() => vi.fn());
const sendJob = vi.hoisted(() => vi.fn());
const readSession = vi.hoisted(() => vi.fn());
vi.mock("@assay/trust", async (original) => ({ ...(await original<typeof TrustModule>()), requestReport }));
vi.mock("@assay/db/queue", () => ({ sendJob }));
vi.mock("../server/ops", () => ({ getQueueClient: async () => ({}) }));
vi.mock("../server/session", () => ({ readSession, resolveOrgContext: readSession }));

const { POST } = await import("../../app/api/v1/trust/[slug]/requests/route");
const { PUT } = await import("../../app/api/v1/orgs/[org]/trust/route");
const { ROUTE_ACCESS } = await import("./define-route");

const body = { name: "Dana", email: "dana@globex.example", company: "Globex" };
const post = (data: unknown, headers: Record<string, string> = { "x-assay-request": "1" }) =>
  POST(new Request("http://localhost/api/v1/trust/acme/requests", { method: "POST", headers, body: JSON.stringify(data) }), { params: Promise.resolve({ slug: "acme" }) });

beforeEach(() => {
  requestReport.mockReset().mockResolvedValue({ orgId: "o1", id: "r1" });
  sendJob.mockReset().mockResolvedValue("job");
});

describe("trust routes", () => {
  it("takes a stranger's request without looking for a session, and tells Slack", async () => {
    const response = await post(body);
    expect([response.status, await response.json()]).toEqual([200, { ok: true }]);
    expect(readSession).not.toHaveBeenCalled();
    expect(requestReport).toHaveBeenCalledWith("acme", { ...body, message: "", website: "" });
    expect(sendJob).toHaveBeenCalledWith({}, "notify.event", { orgId: "o1", kind: "report-request", ref: "r1" });
  });

  it("says the same for a repeat, and when the alert can't be queued", async () => {
    requestReport.mockResolvedValueOnce(null);
    expect(await (await post(body)).json()).toEqual({ ok: true });
    expect(sendJob).not.toHaveBeenCalled();
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    sendJob.mockRejectedValueOnce(new Error("queue down"));
    expect((await post(body)).status).toBe(200);
    expect(log).toHaveBeenCalledOnce();
    log.mockRestore();
  });

  it("refuses bad input and cross-site posts", async () => {
    expect((await post({ ...body, email: "nope" })).status).toBe(400);
    expect((await post(body, {})).status).toBe(403);
    expect((await post(body, { "x-assay-request": "1", origin: "https://evil.example" })).status).toBe(403);
    expect(requestReport).not.toHaveBeenCalled();
  });

  it("keeps the settings to owners and admins", () => {
    const roles = (PUT as unknown as Record<symbol, readonly Role[]>)[ROUTE_ACCESS] ?? [];
    expect([...roles].sort()).toEqual(ROLES.filter((r) => can(r, "org:update")).sort());
  });
});
