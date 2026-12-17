import { createHmac } from "node:crypto";
import { createOrg } from "@assay/auth";
import { auditLog, closeTenantPool, integrations, newId, users, withTenant } from "@assay/db";
import { startTestDatabase, type TestDatabase } from "@assay/db/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { completeGitHubInstall, registerGitHubInstallation, revokeGitHubInstallation, setIacFolders, verifyWebhookSignature, webhookAction } from "./integration";

let testDb: TestDatabase;
let counter = 0;

beforeAll(async () => {
  testDb = await startTestDatabase();
  process.env.DATABASE_URL = testDb.appUrl;
});
afterAll(async () => {
  await closeTenantPool();
  await testDb?.stop();
});

async function makeOrg() {
  counter += 1;
  const userId = newId();
  await testDb.db.insert(users).values({ id: userId, email: `gh-owner-${counter}@example.com`, name: "Owner" });
  const org = await createOrg({ userId, name: "Acme", slug: `acme-gh-${counter}` });
  return { org, owner: { userId, role: "owner" as const } };
}

const installation = (id: number) => ({ id, account: { login: "acme", type: "Organization" as const } });
const rowsOf = (orgId: string) => withTenant(orgId, (tx) => tx.select().from(integrations));

describe("GitHub installations", () => {
  it("links an installation as active, audited, and reactivates it on reinstall", async () => {
    const { org, owner } = await makeOrg();
    const { integrationId } = await registerGitHubInstallation({ actor: owner, orgId: org.id, installation: installation(1001) });
    expect(await rowsOf(org.id)).toEqual([
      expect.objectContaining({ id: integrationId, kind: "github", externalRef: "1001", status: "active", config: { accountLogin: "acme", accountType: "Organization" } }),
    ]);

    expect(await revokeGitHubInstallation(1001, "installation.deleted")).toBe(1);
    expect((await rowsOf(org.id))[0]?.status).toBe("revoked");

    const again = await registerGitHubInstallation({ actor: owner, orgId: org.id, installation: installation(1001) });
    expect(again.integrationId).toBe(integrationId);
    expect((await rowsOf(org.id))[0]?.status).toBe("active");
    const audit = await withTenant(org.id, (tx) => tx.select().from(auditLog));
    expect(audit.map((a) => [a.action, a.actorUserId])).toEqual(
      expect.arrayContaining([
        ["integration.registered", owner.userId],
        ["integration.revoked", null],
      ]),
    );
  });

  it("refuses an installation another org already holds, and roles that can't connect", async () => {
    const a = await makeOrg();
    const b = await makeOrg();
    await registerGitHubInstallation({ actor: a.owner, orgId: a.org.id, installation: installation(2002) });
    await expect(registerGitHubInstallation({ actor: b.owner, orgId: b.org.id, installation: installation(2002) })).rejects.toMatchObject({ code: "integration_claimed" });
    expect(await rowsOf(b.org.id)).toEqual([]);
    await expect(registerGitHubInstallation({ actor: { userId: b.owner.userId, role: "engineer" }, orgId: b.org.id, installation: installation(2003) })).rejects.toMatchObject({ code: "forbidden" });
  });

  it("revoking an unknown installation touches nothing", async () => {
    expect(await revokeGitHubInstallation(999_999, "installation.deleted")).toBe(0);
  });
});

describe("install callback", () => {
  const app = { clientId: "Iv1.client", clientSecret: "client-secret" };
  /** GitHub's OAuth token endpoint and /user/installations for one user who can see installation 3003. */
  const github: typeof fetch = async (input, init) => {
    const url = String(input);
    if (url === "https://github.com/login/oauth/access_token") {
      const { code } = JSON.parse(String(init?.body)) as { code: string };
      return Response.json(code === "good" ? { access_token: "ghu_user" } : { error: "bad_verification_code" });
    }
    if (url === "https://api.github.com/user/installations?per_page=100") {
      expect(new Headers(init?.headers).get("authorization")).toBe("Bearer ghu_user");
      return Response.json({ installations: [{ id: 3003, account: { login: "acme", type: "Organization" } }] });
    }
    throw new Error(`unexpected ${url}`);
  };

  it("links an installation the user can access", async () => {
    const { org, owner } = await makeOrg();
    const done = await completeGitHubInstall({ fetch: github, app, code: "good", installationId: 3003, actor: owner, orgId: org.id });
    expect(done.account).toBe("acme");
    expect((await rowsOf(org.id)).map((r) => r.externalRef)).toEqual(["3003"]);
  });

  it("refuses someone else's installation id and a bad code", async () => {
    const { org, owner } = await makeOrg();
    await expect(completeGitHubInstall({ fetch: github, app, code: "good", installationId: 4004, actor: owner, orgId: org.id })).rejects.toMatchObject({ code: "forbidden" });
    await expect(completeGitHubInstall({ fetch: github, app, code: "bad", installationId: 3003, actor: owner, orgId: org.id })).rejects.toThrow("bad_verification_code");
    expect(await rowsOf(org.id)).toEqual([]);
  });
});

describe("GitHub webhooks", () => {
  const body = JSON.stringify({ action: "deleted", installation: { id: 7 } });
  const sign = (secret: string, raw: string) => `sha256=${createHmac("sha256", secret).update(raw).digest("hex")}`;

  it("accepts only the exact body signed with our secret", () => {
    expect(verifyWebhookSignature("s3cret", body, sign("s3cret", body))).toBe(true);
    expect(verifyWebhookSignature("s3cret", `${body} `, sign("s3cret", body))).toBe(false);
    expect(verifyWebhookSignature("s3cret", body, sign("other", body))).toBe(false);
    expect(verifyWebhookSignature("s3cret", body, null)).toBe(false);
    expect(verifyWebhookSignature("s3cret", body, "sha256=zz")).toBe(false);
  });

  it("maps events to a revoke, a re-sync or nothing", () => {
    expect(webhookAction("installation", { action: "deleted", installation: { id: 7 } })).toEqual({ kind: "revoke", installationId: 7, reason: "installation.deleted" });
    expect(webhookAction("installation", { action: "created", installation: { id: 7 } })).toEqual({ kind: "ignore" });
    expect(webhookAction("branch_protection_rule", { action: "edited", installation: { id: 7 } })).toEqual({ kind: "resync", installationId: 7 });
    expect(webhookAction("pull_request", { action: "closed", installation: { id: 7 }, pull_request: { merged: true } })).toEqual({ kind: "resync", installationId: 7 });
    const merged = { action: "closed", installation: { id: 7 }, repository: { full_name: "acme/infra" }, pull_request: { merged: true, html_url: "https://github.com/acme/infra/pull/9", head: { ref: "assay/fix-aws-05-0a1b2c3d" } } };
    expect(webhookAction("pull_request", merged)).toEqual({ kind: "resync", installationId: 7, mergedFix: { repository: "acme/infra", branch: "assay/fix-aws-05-0a1b2c3d", url: "https://github.com/acme/infra/pull/9" } });
    expect(webhookAction("pull_request", { ...merged, pull_request: { ...merged.pull_request, head: { ref: "feature/x" } } })).toEqual({ kind: "resync", installationId: 7 });
    expect(webhookAction("pull_request", { action: "closed", installation: { id: 7 }, pull_request: { merged: false } })).toEqual({ kind: "ignore" });
    expect(webhookAction("push", { installation: { id: 7 } })).toEqual({ kind: "ignore" });
    expect(webhookAction("repository", {})).toEqual({ kind: "ignore" });
  });
});

describe("setIacFolders", () => {
  it("stores normalised folders per repository, audits them, and keeps them across a reinstall", async () => {
    const { org, owner } = await makeOrg();
    const { integrationId } = await registerGitHubInstallation({ actor: owner, orgId: org.id, installation: installation(5001) });
    const folders = { "Acme/Infra": ["terraform/", "./modules/net", "", "terraform"] };
    expect(await setIacFolders({ actor: owner, orgId: org.id, integrationId, folders })).toEqual({ repositories: 1 });
    const stored = { "acme/infra": ["terraform", "modules/net", ""] };
    expect((await rowsOf(org.id))[0]?.config).toMatchObject({ accountLogin: "acme", iacFolders: stored });
    const audit = await withTenant(org.id, (tx) => tx.select().from(auditLog));
    expect(audit.find((a) => a.action === "integration.iac_folders_updated")?.details).toEqual({ folders: stored });

    await registerGitHubInstallation({ actor: owner, orgId: org.id, installation: installation(5001) });
    expect((await rowsOf(org.id))[0]?.config).toMatchObject({ iacFolders: stored });
  });

  it("refuses escapes, bad repository names, engineers and other kinds", async () => {
    const { org, owner } = await makeOrg();
    const { integrationId } = await registerGitHubInstallation({ actor: owner, orgId: org.id, installation: installation(5002) });
    const set = (folders: Record<string, string[]>, actor: { userId: string; role: "owner" | "engineer" } = owner) => setIacFolders({ actor, orgId: org.id, integrationId, folders });
    await expect(set({ "acme/infra": ["../secrets"] })).rejects.toMatchObject({ code: "invalid_input" });
    await expect(set({ "acme/infra": ["terraform/../.."] })).rejects.toMatchObject({ code: "invalid_input" });
    await expect(set({ infra: ["terraform"] })).rejects.toMatchObject({ code: "invalid_input", message: "Use owner/repository." });
    await expect(set({ "acme/infra": [] })).rejects.toMatchObject({ code: "invalid_input" });
    await expect(set({}, { userId: owner.userId, role: "engineer" })).rejects.toMatchObject({ code: "forbidden" });
    await expect(setIacFolders({ actor: owner, orgId: org.id, integrationId: newId(), folders: {} })).rejects.toMatchObject({ code: "not_found" });
  });
});
