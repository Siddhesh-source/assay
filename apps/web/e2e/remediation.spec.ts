import { auditLog, closeTenantPool, findings, integrations, newId, remediations, testRuns, withTenant } from "@assay/db";
import { expect, test } from "@playwright/test";
import { APP_DATABASE_URL } from "./env";
import { expectAccessible, shoot, signIn } from "./helpers";

const run = Date.now().toString(36);
const owner = `fixer-${run}@example.com`;
const slug = `fixer-${run}`;
const write = { headers: { "x-assay-request": "1" } };

test.afterAll(() => closeTenantPool());

const before = 'resource "aws_s3_bucket" "exports" {\n  bucket = "customer-exports"\n}\n';
const pab = '\nresource "aws_s3_bucket_public_access_block" "exports" {\n  bucket                  = aws_s3_bucket.exports.id\n  block_public_acls       = true\n  block_public_policy     = true\n  ignore_public_acls      = true\n  restrict_public_buckets = true\n}\n';

/** What agent.remediate leaves behind: a finding with a drafted fix, and the GitHub install it came from. */
async function seed(orgId: string) {
  process.env.DATABASE_URL = APP_DATABASE_URL;
  const awsId = newId();
  const githubId = newId();
  const runId = newId();
  const findingId = newId();
  const fixId = newId();
  const now = new Date();
  await withTenant(orgId, async (tx) => {
    await tx.insert(integrations).values({ id: awsId, orgId, kind: "aws", externalRef: `123456789012-${run}`, status: "active" });
    await tx.insert(integrations).values({ id: githubId, orgId, kind: "github", externalRef: `9${Date.now() % 1_000_000}`, status: "active", config: { accountLogin: "acme", accountType: "Organization" } });
    await tx.insert(testRuns).values({ id: runId, orgId, integrationId: awsId, testId: "AWS-05", testVersion: 1, status: "fail", startedAt: now, finishedAt: now, summary: {} });
    await tx.insert(findings).values({
      id: findingId,
      orgId,
      testId: "AWS-05",
      resourceRef: "arn:aws:s3:::customer-exports",
      severity: "critical",
      status: "fix_proposed",
      firstSeenRun: runId,
      lastSeenRun: runId,
      explanation: { headline: "Bucket customer-exports is public", why_it_matters: "Anyone can read it.", what_we_saw: "blockPublicAcls is false", auditor_angle: "CC6.1", effort: "minutes" },
      explainedAt: now,
    });
    await tx.insert(remediations).values({
      id: fixId,
      orgId,
      findingId,
      status: "proposed",
      integrationId: githubId,
      repository: "acme/infra",
      baseBranch: "main",
      baseSha: "base1",
      changes: [{ path: "infra/s3.tf", before, after: `${before}${pab}`, created: false, blobSha: "blob1" }],
      checks: [
        { name: "guardrails", status: "pass", detail: "7 changed lines; exact match, allowed folders and the IAM diff all passed." },
        { name: "fmt", status: "pass", detail: "Formatted." },
        { name: "validate", status: "skipped", detail: "No provider mirror on this worker." },
      ],
      prTitle: "fix(security): block public access to customer-exports",
      prBody: "## What\nAdds a public access block to customer-exports.\n\n## Why\nAWS-05 failed: the bucket allowed public ACLs.",
      risk: "low",
    });
  });
  return { findingId, fixId };
}

test("review a drafted fix: the diff, checks and PR preview, then approve; set fix folders", async ({ browser }) => {
  const page = await (await browser.newContext()).newPage();
  await signIn(page, owner);
  const created = await page.request.post("/api/v1/orgs", { ...write, data: { name: `Fixer ${run}`, slug } });
  expect(created.status()).toBe(201);
  const { org } = (await created.json()) as { org: { id: string } };
  const { findingId, fixId } = await seed(org.id);

  await page.goto(`/${slug}/findings?f=${findingId}`);
  const drawer = page.getByRole("dialog", { name: "Bucket customer-exports is public" });
  await drawer.getByRole("tab", { name: "Proposed fix" }).click();
  await expect(drawer.getByRole("table", { name: "Changes to infra/s3.tf" })).toContainText("block_public_acls");
  await expect(drawer).toContainText("Low risk");
  await expect(drawer).toContainText("fix(security): block public access to customer-exports");
  await expect(drawer).toContainText("No provider mirror on this worker.");
  await expectAccessible(page, "proposed fix");
  await shoot(page, "proposed-fix");

  await drawer.getByRole("button", { name: "Approve and open PR" }).click();
  await expect(drawer).toContainText("Approved. Opening the pull request…");
  const audit = await withTenant(org.id, (tx) => tx.select().from(auditLog));
  expect(audit.find((a) => a.action === "remediation.approved")?.targetId).toBe(fixId);

  // Where fixes may go, per repository.
  await page.goto(`/${slug}/settings/integrations`);
  const box = page.getByLabel("Folders Assay may change");
  await box.fill("acme/infra: terraform/prod, /");
  await page.getByRole("button", { name: "Save folders" }).click();
  await expect(page.getByText("1 repository has its own folders.")).toBeVisible();
  await expectAccessible(page, "integrations with fix folders");
  await page.reload();
  await expect(page.getByLabel("Folders Assay may change")).toHaveValue("acme/infra: terraform/prod, /");
});
