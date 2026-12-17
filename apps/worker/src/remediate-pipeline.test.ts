import { createFakeProvider, type FakeReply } from "@assay/ai";
import { agentRuns, closeTenantPool, findings, integrations, newId, orgs, remediations, testRuns, users, withTenant } from "@assay/db";
import { b64, fakeGitHub, type FakeRoute } from "@assay/connectors/testing";
import { startTestDatabase, type TestDatabase } from "@assay/db/testing";
import { createMemoryStorage } from "@assay/ledger";
import type { TerraformResult } from "@assay/remediation/terraform";
import { generateKeyPairSync } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { giveUp, remediateFinding, type RemediateDeps } from "./remediate";

let testDb: TestDatabase;
const storage = createMemoryStorage();
const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const github = { appId: "1", privateKey: privateKey.export({ type: "pkcs8", format: "pem" }).toString() };
const now = new Date("2026-12-17T08:00:00Z");

beforeAll(async () => {
  testDb = await startTestDatabase();
  process.env.DATABASE_URL = testDb.appUrl;
});
afterAll(async () => {
  await closeTenantPool();
  await testDb?.stop();
});

const s3tf = 'resource "aws_s3_bucket" "exports" {\n  bucket = "customer-exports"\n}\n';
const providers = 'provider "aws" {\n  region = "ap-south-1"\n}\n';
const search = encodeURIComponent('"customer-exports" aws_s3_bucket language:HCL org:acme');
const repoRoutes = (items: { path: string; repository: { full_name: string } }[], scanned: string[] = []): Record<string, FakeRoute> => ({
  // The scan fallback: what the installation can see, when code search has nothing.
  "GET /installation/repositories?per_page=100": { body: { repositories: scanned.map((full_name) => ({ full_name, default_branch: "main" })) } },
  "GET /repos/acme/infra/git/trees/main?recursive=1": { body: { tree: [{ path: "infra/s3.tf", type: "blob", size: s3tf.length }, { path: "infra/providers.tf", type: "blob", size: providers.length }] } },
  "GET /repos/acme/infra/contents/infra/s3.tf?ref=main": { body: { type: "file", size: s3tf.length, sha: "blob-s3", encoding: "base64", content: b64(s3tf) } },
  "GET /repos/acme/infra/contents/infra/providers.tf?ref=main": { body: { type: "file", size: providers.length, sha: "blob-p", encoding: "base64", content: b64(providers) } },
  "POST /app/installations/42/access_tokens": { status: 201, body: { token: "ghs_test" } },
  [`GET /search/code?q=${search}&per_page=20`]: { body: { items } },
  "GET /repos/acme/infra": { body: { default_branch: "main" } },
  "GET /repos/acme/infra/commits/main": { body: { sha: "base123" } },
  "GET /repos/acme/infra/contents/infra/s3.tf?ref=base123": { body: { type: "file", size: s3tf.length, sha: "blob-s3", encoding: "base64", content: b64(s3tf) } },
  "GET /repos/acme/infra/contents/infra/providers.tf?ref=base123": { body: { type: "file", size: providers.length, sha: "blob-p", encoding: "base64", content: b64(providers) } },
  "GET /repos/acme/infra/contents/infra?ref=base123": { body: [{ type: "file", path: "infra/s3.tf" }, { type: "file", path: "infra/providers.tf" }] },
});
const found = [{ path: "infra/s3.tf", repository: { full_name: "acme/infra" } }];

const pab = '\nresource "aws_s3_bucket_public_access_block" "exports" {\n  bucket                  = aws_s3_bucket.exports.id\n  block_public_acls       = true\n  block_public_policy     = true\n  ignore_public_acls      = true\n  restrict_public_buckets = true\n}\n';
const proposal = (before: string) =>
  JSON.stringify({ status: "ok", edits: [{ path: "infra/s3.tf", before, after: `${before}${pab}` }], pr_title: "fix(security): block public access to customer-exports", pr_body: "## What\nBlocks public access.", risk: "low" });
const good = proposal('  bucket = "customer-exports"\n}\n');

const tfOk: TerraformResult = { status: "checked", ok: true, checks: [{ name: "fmt", status: "pass", detail: "Formatted." }, { name: "validate", status: "skipped", detail: "No provider mirror." }] };

async function seed(opts: { github?: boolean; status?: "requested" | "rejected" } = {}) {
  const orgId = newId();
  const userId = newId();
  const awsId = newId();
  const runId = newId();
  const findingId = newId();
  const requestId = newId();
  await testDb.db.insert(orgs).values({ id: orgId, name: "Org", slug: `org-${orgId.slice(-12)}` });
  await testDb.db.insert(users).values({ id: userId, email: `eng-${userId}@example.com`, name: "Eng" });
  await withTenant(orgId, async (tx) => {
    await tx.insert(integrations).values({ id: awsId, orgId, kind: "aws", externalRef: `1234-${orgId.slice(-6)}`, status: "active" });
    if (opts.github !== false) await tx.insert(integrations).values({ id: newId(), orgId, kind: "github", externalRef: "42", status: "active", config: { accountLogin: "acme", accountType: "Organization" } });
    await tx.insert(testRuns).values({ id: runId, orgId, integrationId: awsId, testId: "AWS-05", testVersion: 1, status: "fail", startedAt: now, finishedAt: now, summary: {} });
    await tx.insert(findings).values({ id: findingId, orgId, testId: "AWS-05", resourceRef: "arn:aws:s3:::customer-exports", severity: "critical", status: "open", firstSeenRun: runId, lastSeenRun: runId });
    await tx.insert(remediations).values({ id: requestId, orgId, findingId, status: opts.status ?? "requested", requestedBy: userId });
  });
  return { job: { orgId, findingId, requestedBy: userId }, requestId };
}

const read = (orgId: string) =>
  withTenant(orgId, async (tx) => ({ fix: (await tx.select().from(remediations))[0], finding: (await tx.select().from(findings))[0], runs: await tx.select().from(agentRuns) }));

function deps(replies: (string | FakeReply)[], routes: Record<string, FakeRoute>, tf: TerraformResult = tfOk): { deps: RemediateDeps; calls: ReturnType<typeof fakeGitHub>["calls"]; model: ReturnType<typeof createFakeProvider> } {
  const gh = fakeGitHub(routes);
  const model = createFakeProvider(replies);
  return { deps: { storage, models: () => model, github, fetch: gh.fetchFn, now: () => now, checkTerraform: async () => tf }, calls: gh.calls, model };
}

describe("agent.remediate", () => {
  it("drafts a proposal from the repo's Terraform and only reads GitHub", async () => {
    const { job, requestId } = await seed();
    const { deps: d, calls } = deps([good], repoRoutes(found));
    expect(await remediateFinding(d, job)).toEqual({ status: "proposed" });

    const { fix, finding, runs } = await read(job.orgId);
    expect(fix).toMatchObject({ id: requestId, status: "proposed", repository: "acme/infra", baseBranch: "main", baseSha: "base123", risk: "low", prTitle: "fix(security): block public access to customer-exports", reason: null });
    expect(fix?.changes).toEqual([{ path: "infra/s3.tf", before: s3tf, after: s3tf.replace('  bucket = "customer-exports"\n}\n', `  bucket = "customer-exports"\n}\n${pab}`), created: false, blobSha: "blob-s3" }]);
    expect(fix?.checks?.map((c) => `${c.name}:${c.status}`)).toEqual(["guardrails:pass", "fmt:pass", "validate:skipped"]);
    expect(finding?.status).toBe("fix_proposed");
    expect(runs).toHaveLength(1);
    expect(calls.filter((c) => c.method !== "GET").map((c) => c.url)).toEqual(["/app/installations/42/access_tokens"]);
  });

  it("finds the Terraform by scanning when code search has no index for the account", async () => {
    const { job } = await seed();
    const { deps: d, calls } = deps([good], repoRoutes([], ["acme/infra"]));
    expect(await remediateFinding(d, job)).toEqual({ status: "proposed" });
    expect((await read(job.orgId)).fix).toMatchObject({ repository: "acme/infra", baseSha: "base123" });
    expect(calls.filter((c) => c.method !== "GET").map((c) => c.url)).toEqual(["/app/installations/42/access_tokens"]);
  });

  it("feeds a guardrail failure back once and keeps the repaired answer", async () => {
    const { job } = await seed();
    const { deps: d, model } = deps([proposal("  bucket = customer-exports\n"), good], repoRoutes(found));
    expect(await remediateFinding(d, job)).toEqual({ status: "proposed" });
    expect(model.requests[1]?.messages.at(-1)?.content).toContain('The "before" text for infra/s3.tf matches nothing');
  });

  it("feeds a terraform fmt failure back too", async () => {
    const { job } = await seed();
    let calls = 0;
    const tf = async (): Promise<TerraformResult> => (++calls === 1 ? { status: "checked", ok: false, checks: [{ name: "fmt", status: "fail", detail: "Not in terraform fmt style: infra/s3.tf" }] } : tfOk);
    const { deps: d, model } = deps([good, good], repoRoutes(found));
    expect(await remediateFinding({ ...d, checkTerraform: tf }, job)).toEqual({ status: "proposed" });
    expect(model.requests[1]?.messages.at(-1)?.content).toContain("terraform fmt failed: Not in terraform fmt style");
  });

  it("needs a human when GitHub isn't connected, the resource isn't in code, or the model says so", async () => {
    const none = await seed({ github: false });
    expect(await remediateFinding(deps([good], {}).deps, none.job)).toMatchObject({ status: "needs_human", reason: "Connect GitHub so Assay can find the Terraform that defines this resource." });

    const missing = await seed();
    expect(await remediateFinding(deps([good], repoRoutes([])).deps, missing.job)).toMatchObject({ reason: 'No Terraform in your connected GitHub accounts defines "customer-exports" (aws_s3_bucket).' });

    const elsewhere = await seed();
    expect(await remediateFinding(deps([good], repoRoutes([{ path: "src/legacy/s3.tf", repository: { full_name: "acme/app" } }])).deps, elsewhere.job)).toMatchObject({
      reason: expect.stringContaining("is in acme/app/src/legacy/s3.tf, outside the folders Assay may change"),
    });

    const asked = await seed();
    expect(await remediateFinding(deps([JSON.stringify({ status: "needs_human", reason: "Two buckets share this name across workspaces." })], repoRoutes(found)).deps, asked.job)).toMatchObject({ reason: "Two buckets share this name across workspaces." });
    const { fix, finding } = await read(asked.job.orgId);
    expect(fix).toMatchObject({ status: "needs_human", changes: null });
    expect(finding?.status).toBe("open");
  });

  it("keeps an unchecked diff for a human when Terraform isn't installed", async () => {
    const { job } = await seed();
    const unavailable: TerraformResult = { status: "unavailable", reason: "Terraform isn't installed on this worker (terraform), so the fix couldn't be checked." };
    expect(await remediateFinding(deps([good], repoRoutes(found), unavailable).deps, job)).toMatchObject({ status: "needs_human", reason: unavailable.reason });
    const { fix, finding } = await read(job.orgId);
    expect(fix?.changes).toHaveLength(1);
    expect(fix?.checks?.map((c) => c.name)).toEqual(["guardrails"]);
    expect(finding?.status).toBe("open");
  });

  it("leaves a discarded request alone, and gives up visibly after the last retry", async () => {
    const discarded = await seed({ status: "rejected" });
    expect(await remediateFinding(deps([good], repoRoutes(found)).deps, discarded.job)).toEqual({ skipped: "no open request" });

    const failing = await seed();
    await giveUp(failing.job, "Groq returned 503");
    expect((await read(failing.job.orgId)).fix).toMatchObject({ status: "needs_human", reason: "Drafting failed twice (Groq returned 503). Ask again later." });
  });
});
