// @vitest-environment node
import type * as AuthModule from "@assay/auth";
import { beforeEach, describe, expect, it, vi } from "vitest";

const send = vi.hoisted(() => vi.fn());
const createInvite = vi.hoisted(() => vi.fn());
vi.mock("@assay/auth", async (original) => ({ ...(await original<typeof AuthModule>()), createInvite }));
vi.mock("../server/email", () => ({ getEmailTransport: () => ({ send }) }));
vi.mock("../server/env", () => ({ env: () => ({ BETTER_AUTH_URL: "https://assay.example" }) }));
vi.mock("../server/session", () => ({
  readSession: vi.fn(),
  requireRecentAuth: () => undefined,
  resolveOrgContext: async () => ({ status: "ok", ctx: { user: { id: "u1", name: "Neha", email: "n@example.com" }, org: { id: "o1", name: "Acme", slug: "acme" }, role: "owner" } }),
}));
const { EmailError } = await import("@assay/auth");
const { POST } = await import("../../app/api/v1/orgs/[org]/invites/route");

const post = () =>
  POST(new Request("http://localhost/api/v1/orgs/acme/invites", { method: "POST", headers: { "x-assay-request": "1" }, body: JSON.stringify({ email: "dev@example.com", role: "engineer" }) }), { params: Promise.resolve({ org: "acme" }) });

beforeEach(() => {
  send.mockReset();
  createInvite.mockReset().mockImplementation(async (input: { deliver: (token: string, email: string) => Promise<void> }) => {
    await input.deliver("tok", "dev@example.com");
    return { invite: { id: "i1", email: "dev@example.com" }, token: "tok" };
  });
});

describe("POST invites", () => {
  it("emails the link and never returns it", async () => {
    const response = await post();
    expect(response.status).toBe(201);
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ to: "dev@example.com", link: "https://assay.example/invite/tok" }));
    expect(await response.text()).not.toContain("tok");
  });

  it.each([["sender", "sending address isn't accepted"], ["recipient", "refused by the mail service"], ["unavailable", "Try again in a minute"]] as const)("says what went wrong: %s", async (reason, text) => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    send.mockRejectedValue(new EmailError(reason, "status"));
    const response = await post();
    expect(response.status).toBe(502);
    expect(await response.json()).toMatchObject({ error: { code: "email_not_sent", message: expect.stringContaining(text) as string } });
    log.mockRestore();
  });
});
