import { createVerify, generateKeyPairSync } from "node:crypto";
import { closeTenantPool, evidence, findings, integrations, newId, orgs, testRuns, withTenant } from "@assay/db";
import { createBoss, ensureQueues } from "@assay/db/queue";
import { startTestDatabase, type TestDatabase } from "@assay/db/testing";
import { createMemoryStorage, verifyChain } from "@assay/ledger";
import type { PgBoss } from "pg-boss";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { syncGitHub } from "./github-sync";
import { runTests } from "./test-run";

let testDb: TestDatabase;
let boss: PgBoss;
const storage = createMemoryStorage();
const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } });
const github = { appId: "12345", privateKey };
const now = new Date("2026-12-17T08:00:00Z");

beforeAll(async () => {
  testDb = await startTestDatabase();
  process.env.DATABASE_URL = testDb.appUrl;
  boss = createBoss(testDb.appUrl, "worker");
  boss.on("error", (error) => console.error(error));
  await boss.start();
  await ensureQueues(boss);
});
afterAll(async () => {
  await boss?.stop({ graceful: false });
  await closeTenantPool();
  await testDb?.stop();
});

/** GitHub for installation 55: the token only for a JWT our app key signed; one unprotected repo. */
const fakeGitHub: typeof fetch = async (input, init) => {
  const url = String(input).replace("https://api.github.com", "");
  const auth = new Headers(init?.headers).get("authorization") ?? "";
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
  if (url.startsWith("/app/installations/")) {
    const [header = "", claims = "", sig = ""] = auth.replace("Bearer ", "").split(".");
    const valid = createVerify("RSA-SHA256").update(`${header}.${claims}`).verify(publicKey, sig, "base64url");
    const { iss } = JSON.parse(Buffer.from(claims, "base64url").toString()) as { iss: string };
    if (!valid || iss !== "12345") return json({ message: "Bad credentials" }, 401);
    return url === "/app/installations/55/access_tokens" ? json({ token: "ghs_installation" }, 201) : json({ message: "Not Found" }, 404);
  }
  expect(auth).toBe("Bearer ghs_installation");
  const routes: Record<string, () => Response> = {
    "/orgs/acme": () => json({ two_factor_requirement_enabled: true }),
    "/orgs/acme/members?filter=2fa_disabled&per_page=100": () => json([]),
    "/installation/repositories?per_page=100": () => json({ repositories: [{ full_name: "acme/api", archived: false, private: true, default_branch: "main" }] }),
    "/repos/acme/api": () => json({ full_name: "acme/api", security_and_analysis: { secret_scanning: { status: "disabled" } } }),
    "/repos/acme/api/branches/main/protection": () => json({ message: "Branch not protected" }, 404),
    "/repos/acme/api/rules/branches/main?per_page=100": () => json([]),
    "/repos/acme/api/vulnerability-alerts": () => new Response(null, { status: 404 }),
    "/repos/acme/api/pulls?state=closed&sort=updated&direction=desc&per_page=100": () => json([]),
  };
  const route = routes[url];
  if (!route) throw new Error(`unexpected ${url}`);
  return route();
};

async function seed(installationId: string) {
  const orgId = newId();
  const integrationId = newId();
  await testDb.db.insert(orgs).values({ id: orgId, name: "Org", slug: `org-${orgId.slice(-12)}` });
  await withTenant(orgId, (tx) =>
    tx.insert(integrations).values({ id: integrationId, orgId, kind: "github", externalRef: installationId, status: "active", config: { accountLogin: "acme", accountType: "Organization" } }),
  );
  return { orgId, integrationId };
}

describe("sync.github then test.run", () => {
  it("records 6 GitHub runs whose evidence verifies, with findings for the unprotected repo", async () => {
    const job = await seed("55");
    const synced = await syncGitHub({ boss, storage, github, fetch: fakeGitHub, now: () => now }, job);
    if ("skipped" in synced) throw new Error(synced.skipped);
    const result = await runTests({ boss, storage }, { ...job, snapshotId: synced.snapshotId });

    expect(result.statuses).toEqual({ "GH-01": "pass", "GH-02": "fail", "GH-03": "fail", "GH-04": "not_applicable", "GH-05": "fail", "GH-06": "fail" });
    const rows = await withTenant(job.orgId, async (tx) => ({ runs: await tx.select().from(testRuns), records: await tx.select().from(evidence), open: await tx.select().from(findings) }));
    expect(rows.runs).toHaveLength(6);
    expect(rows.records).toHaveLength(6);
    expect(await verifyChain(job.orgId, { storage })).toMatchObject({ ok: true, head: { seq: 6n } });
    expect(rows.open.map((f) => f.testId).sort()).toEqual(["GH-02", "GH-03", "GH-05", "GH-06"]);
    const stored = [...storage.objects.entries()].filter(([k]) => k.startsWith(`org/${job.orgId}/`)).map(([, v]) => Buffer.from(v).toString());
    expect(stored.join("")).not.toContain("ghs_installation");
  });

  it("marks an uninstalled app's integration as error instead of retrying forever", async () => {
    const job = await seed("66");
    expect(await syncGitHub({ boss, storage, github, fetch: fakeGitHub, now: () => now }, job)).toEqual({ skipped: "installation not found" });
    const [row] = await withTenant(job.orgId, (tx) => tx.select().from(integrations));
    expect(row?.status).toBe("error");
  });

  it("fails loudly when this worker has no GitHub App key", async () => {
    const job = await seed("77");
    await expect(syncGitHub({ boss, storage, github: null }, job)).rejects.toThrow("isn't configured");
  });
});
