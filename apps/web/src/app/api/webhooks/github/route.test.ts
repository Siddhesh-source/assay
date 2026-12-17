// @vitest-environment node
import { createHmac } from "node:crypto";
import type * as Connectors from "@assay/connectors";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  revoke: vi.fn(async () => 1),
  find: vi.fn(async () => [] as { orgId: string; integrationId: string; status: string }[]),
  send: vi.fn(async () => "job"),
  secret: "w".repeat(32) as string | undefined,
}));
vi.mock("@assay/connectors", async (actual) => ({ ...(await actual<typeof Connectors>()), revokeGitHubInstallation: mocks.revoke }));
vi.mock("@assay/db", () => ({ findIntegrationsByRef: mocks.find }));
vi.mock("@assay/db/queue", () => ({ sendJob: mocks.send }));
vi.mock("../../../../lib/server/ops", () => ({ getQueueClient: async () => ({}) }));
vi.mock("../../../../lib/server/env", () => ({ env: () => ({ GITHUB_APP_WEBHOOK_SECRET: mocks.secret }) }));

const { POST } = await import("./route");

const hook = (event: string, payload: unknown, secret = mocks.secret ?? "") => {
  const body = JSON.stringify(payload);
  return new Request("http://localhost/api/webhooks/github", {
    method: "POST",
    headers: { "x-github-event": event, "x-hub-signature-256": `sha256=${createHmac("sha256", secret).update(body).digest("hex")}` },
    body,
  });
};

beforeEach(() => {
  mocks.secret = "w".repeat(32);
  for (const m of [mocks.revoke, mocks.find, mocks.send]) m.mockClear();
});

describe("POST /api/webhooks/github", () => {
  it("rejects a bad signature before acting", async () => {
    const res = await POST(hook("installation", { action: "deleted", installation: { id: 7 } }, "x".repeat(32)));
    expect(res.status).toBe(401);
    expect(mocks.revoke).not.toHaveBeenCalled();
  });

  it("is off (404) when no webhook secret is configured", async () => {
    mocks.secret = undefined;
    expect((await POST(hook("installation", {}, "x"))).status).toBe(404);
  });

  it("revokes on uninstall", async () => {
    expect((await POST(hook("installation", { action: "deleted", installation: { id: 7 } }))).status).toBe(202);
    expect(mocks.revoke).toHaveBeenCalledWith(7, "installation.deleted");
  });

  it("queues a re-sync only for active integrations on the installation", async () => {
    mocks.find.mockResolvedValueOnce([
      { orgId: "o1", integrationId: "i1", status: "active" },
      { orgId: "o2", integrationId: "i2", status: "revoked" },
    ]);
    expect((await POST(hook("branch_protection_rule", { action: "edited", installation: { id: 7 } }))).status).toBe(202);
    expect(mocks.find).toHaveBeenCalledWith("github", "7");
    expect(mocks.send).toHaveBeenCalledTimes(1);
    expect(mocks.send).toHaveBeenCalledWith({}, "sync.github", { orgId: "o1", integrationId: "i1" });
  });

  it("ignores other events", async () => {
    expect((await POST(hook("push", { installation: { id: 7 } }))).status).toBe(202);
    expect(mocks.find).not.toHaveBeenCalled();
    expect(mocks.revoke).not.toHaveBeenCalled();
  });
});
