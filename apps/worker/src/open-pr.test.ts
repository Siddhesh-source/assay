import { b64, fakeGitHub, type FakeRoute } from "@assay/connectors/testing";
import { auditLog, closeTenantPool, findings, integrations, newId, orgs, remediations, testRuns, users, withTenant } from "@assay/db";
import { startTestDatabase, type TestDatabase } from "@assay/db/testing";
import { generateKeyPairSync } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { fixBranch, openPullRequest } from "./open-pr";

let testDb: TestDatabase;
const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const github = { appId: "1", privateKey: privateKey.export({ type: "pkcs8", format: "pem" }).toString() };

beforeAll(async () => {
  testDb = await startTestDatabase();
  process.env.DATABASE_URL = testDb.appUrl;
});
afterAll(async () => {
  await closeTenantPool();
  await testDb?.stop();
});

const before = 'resource "aws_s3_bucket" "exports" {}\n';
const after = `${before}\nresource "aws_s3_bucket_public_access_block" "exports" {}\n`;

async function seed(status: "approved" | "proposed" = "approved") {
  const orgId = newId();
  const userId = newId();
  const ghId = newId();
  const runId = newId();
  const findingId = newId();
  const fixId = newId();
  await testDb.db.insert(orgs).values({ id: orgId, name: "Org", slug: `org-${orgId.slice(-12)}` });
  await testDb.db.insert(users).values({ id: userId, email: `eng-${userId}@example.com`, name: "Eng" });
  await withTenant(orgId, async (tx) => {
    await tx.insert(integrations).values({ id: ghId, orgId, kind: "github", externalRef: "42", status: "active", config: { accountLogin: "acme", accountType: "Organization" } });
    await tx.insert(testRuns).values({ id: runId, orgId, integrationId: ghId, testId: "AWS-05", testVersion: 1, status: "fail", startedAt: new Date(), finishedAt: new Date(), summary: {} });
    await tx.insert(findings).values({ id: findingId, orgId, testId: "AWS-05", resourceRef: "arn:aws:s3:::customer-exports", severity: "critical", status: "fix_proposed", firstSeenRun: runId, lastSeenRun: runId });
    await tx.insert(remediations).values({
      id: fixId,
      orgId,
      findingId,
      status,
      approvedBy: userId,
      integrationId: ghId,
      repository: "acme/infra",
      baseBranch: "main",
      baseSha: "base1",
      changes: [{ path: "infra/s3.tf", before, after, created: false, blobSha: "blob-s3" }],
      prTitle: "fix(security): block public access to customer-exports",
      prBody: "## What\nBlocks public access.",
    });
  });
  return { orgId, userId, findingId, fixId, branch: fixBranch("AWS-05", fixId) };
}

function routes(branch: string, mainSha = "blob-s3"): Record<string, FakeRoute> {
  const file = (content: string, sha: string) => ({ body: { type: "file", size: content.length, sha, encoding: "base64", content: b64(content) } });
  return {
    "POST /app/installations/42/access_tokens": { status: 201, body: { token: "ghs_test" } },
    [`GET /repos/acme/infra/pulls?head=${encodeURIComponent(`acme:${branch}`)}&state=all&per_page=1`]: { body: [] },
    "GET /repos/acme/infra/git/ref/heads/main": { body: { object: { sha: "head2" } } },
    "GET /repos/acme/infra/contents/infra/s3.tf?ref=head2": file(before, mainSha),
    "POST /repos/acme/infra/git/refs": { status: 201, body: {} },
    [`GET /repos/acme/infra/contents/infra/s3.tf?ref=${encodeURIComponent(branch)}`]: file(before, "blob-s3"),
    "PUT /repos/acme/infra/contents/infra/s3.tf": { body: {} },
    "POST /repos/acme/infra/pulls": { status: 201, body: { number: 9, html_url: "https://github.com/acme/infra/pull/9" } },
  };
}

const state = (orgId: string) =>
  withTenant(orgId, async (tx) => ({ fix: (await tx.select().from(remediations))[0], finding: (await tx.select().from(findings))[0], audit: await tx.select().from(auditLog) }));

describe("remediation.open-pr", () => {
  it("opens the approved fix's pull request on its own branch and records it", async () => {
    const s = await seed();
    expect(s.branch).toMatch(/^assay\/fix-aws-05-[0-9a-f]{8}$/);
    const gh = fakeGitHub(routes(s.branch));
    expect(await openPullRequest({ github, fetch: gh.fetchFn }, { orgId: s.orgId, remediationId: s.fixId })).toEqual({ opened: "https://github.com/acme/infra/pull/9" });
    const { fix, audit } = await state(s.orgId);
    expect(fix).toMatchObject({ status: "approved", branch: s.branch, prNumber: 9, prUrl: "https://github.com/acme/infra/pull/9" });
    expect(audit).toMatchObject([{ action: "remediation.pr_opened", actorUserId: s.userId, details: { branch: s.branch, number: 9 } }]);
    // Done once: a duplicate job finds the PR recorded and does nothing.
    expect(await openPullRequest({ github, fetch: fakeGitHub({}).fetchFn }, { orgId: s.orgId, remediationId: s.fixId })).toMatchObject({ skipped: expect.any(String) });
  });

  it("sends the fix back to a person, pushing nothing, when the file moved on", async () => {
    const s = await seed();
    const gh = fakeGitHub(routes(s.branch, "blob-new"));
    expect(await openPullRequest({ github, fetch: gh.fetchFn }, { orgId: s.orgId, remediationId: s.fixId })).toEqual({ stale: "infra/s3.tf" });
    expect(gh.calls.filter((c) => c.method !== "GET").map((c) => c.url)).toEqual(["/app/installations/42/access_tokens"]);
    const { fix, finding } = await state(s.orgId);
    expect(fix).toMatchObject({ status: "needs_human", reason: "infra/s3.tf changed on the default branch after this fix was drafted. Nothing was pushed; ask for a new fix.", prUrl: null });
    expect(finding?.status).toBe("open");
  });

  it("says what to do when GitHub refuses the write", async () => {
    const s = await seed();
    const gh = fakeGitHub({ ...routes(s.branch), "POST /repos/acme/infra/git/refs": { status: 403, body: { message: "Resource not accessible by integration" } } });
    expect(await openPullRequest({ github, fetch: gh.fetchFn }, { orgId: s.orgId, remediationId: s.fixId })).toEqual({ stale: "github 403" });
    expect((await state(s.orgId)).fix).toMatchObject({ status: "needs_human", reason: expect.stringContaining("needs Contents and Pull requests write on acme/infra") });
  });

  it("never acts on a fix nobody approved", async () => {
    const s = await seed("proposed");
    const gh = fakeGitHub({});
    expect(await openPullRequest({ github, fetch: gh.fetchFn }, { orgId: s.orgId, remediationId: s.fixId })).toMatchObject({ skipped: expect.any(String) });
    expect(gh.calls).toEqual([]);
  });
});
