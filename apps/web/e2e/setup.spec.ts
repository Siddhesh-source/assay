import { closeTenantPool, findOrgBySlug, integrations, newId, notifyEvent, testRuns, withTenant } from "@assay/db";
import { createBoss } from "@assay/db/queue";
import { expect, test } from "@playwright/test";
import { APP_DATABASE_URL } from "./env";
import { expectAccessible, shoot, signIn } from "./helpers";

const run = Date.now().toString(36);
const slug = `setup-${run}`;
const FAILING = new Set(["AWS-05", "AWS-07"]);

test.afterAll(() => closeTenantPool());

/** Writes AWS results and the live event in one transaction, as test.run does in the worker. */
async function resultsArrive(orgId: string) {
  await withTenant(orgId, async (tx) => {
    const [aws] = await tx.select().from(integrations);
    const at = new Date();
    const rows = Array.from({ length: 8 }, (_, i) => `AWS-0${i + 1}`).map((testId) => ({ id: newId(), orgId, integrationId: aws?.id ?? "", testId, testVersion: 1, status: FAILING.has(testId) ? ("fail" as const) : ("pass" as const), startedAt: at, finishedAt: at, summary: {} }));
    await tx.insert(testRuns).values(rows);
    await notifyEvent(tx, { orgId, type: "run.finished", ids: rows.map((r) => r.id) });
  });
}

test("a new org connects AWS and watches its first scan arrive", async ({ page }) => {
  process.env.DATABASE_URL = APP_DATABASE_URL;
  await signIn(page, `setup-${run}@example.com`);
  await expect(page).toHaveURL(/\/onboarding\/org$/);
  await page.getByLabel("Organisation name").fill(`Setup ${run}`);
  await expect(page.getByText(`assay.app/${slug} is available.`)).toBeVisible();
  await shoot(page, "onboarding-org");
  await page.getByRole("button", { name: "Create organisation" }).click();

  await expect(page).toHaveURL(new RegExp(`/${slug}/setup$`));
  await expect(page.getByRole("heading", { name: "Connect your systems" })).toBeVisible();
  await expectAccessible(page, "setup, nothing connected");
  await shoot(page, "setup-start");

  // GitHub sends people back here, not to the integrations page.
  const install = await page.request.get(`/api/v1/orgs/${slug}/integrations/github/install?from=setup`, { maxRedirects: 0 });
  const state = new URL(install.headers().location ?? "").searchParams.get("state") ?? "";
  const back = await page.request.get(`/api/v1/integrations/github/callback?state=${encodeURIComponent(state)}&setup_action=request`, { maxRedirects: 0 });
  expect(back.headers().location).toBe(`/${slug}/setup?github=requested`);
  expect((await page.request.get(`/api/v1/orgs/${slug}/integrations/github/install?from=//evil.example`, { maxRedirects: 0 })).status()).toBe(400);

  await page.getByLabel("Account ID", { exact: true }).fill("1234 5678 9012");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("button", { name: "Verify connection" })).toBeVisible();
  await shoot(page, "setup-aws-role");
  await page.getByRole("button", { name: "Verify connection" }).click();
  await expect(page.getByText("Connected, scanning")).toBeVisible();
  await expect(page.getByText(/Reading your settings/)).toBeVisible();
  await shoot(page, "setup-scanning");

  // Connecting queued exactly one scan; nobody waits for the hourly sweep.
  const org = await findOrgBySlug(slug);
  const orgId = org?.id ?? "";
  const boss = createBoss(APP_DATABASE_URL, "client");
  await boss.start();
  expect(await boss.findJobs("sync.aws", { data: { orgId } })).toHaveLength(1);
  await boss.stop({ graceful: false });

  // The results land on the open page, with no reload.
  await page.evaluate(() => void ((window as unknown as { still: boolean }).still = true));
  await resultsArrive(orgId);
  const scan = page.getByTestId("scan-aws");
  await expect(scan.getByText("8 of 8 checked")).toBeVisible();
  await expect(scan.getByText("GuardDuty isn't enabled")).toBeVisible();
  await expect(scan.getByText("Needs work")).toHaveCount(2);
  await expect(page.locator("dd").first()).toHaveText(/^88$/); // seen and spoken: both read 8
  expect(await page.evaluate(() => (window as unknown as { still?: boolean }).still)).toBe(true);
  await expectAccessible(page, "setup with results");
  await shoot(page, "setup-results");

  await page.getByRole("link", { name: "See your readiness" }).click();
  await expect(page.getByRole("heading", { name: "2 of 8 checks need work" })).toBeVisible();
  await page.getByRole("button", { name: "Run a scan now" }).click();
  await expect(page.getByText("Scanning. Results appear here as they arrive.")).toBeVisible();

  // Signing in again goes to the overview, not back to setup.
  await page.goto("/");
  await expect(page).toHaveURL(new RegExp(`/${slug}/overview$`));
});
