import { closeTenantPool, findings, integrations, newId, testRuns, withTenant } from "@assay/db";
import { expect, test } from "@playwright/test";
import { APP_DATABASE_URL } from "./env";
import { expectAccessible, expectNoSidewaysScroll, shoot, signIn } from "./helpers";

const run = Date.now().toString(36);
const owner = `triage-${run}@example.com`;
const slug = `triage-${run}`;
const write = { headers: { "x-assay-request": "1" } };

test.afterAll(() => closeTenantPool());

/** Seeds what a first scan leaves behind: one AWS integration, three failed tests, three findings. */
async function seed(orgId: string) {
  process.env.DATABASE_URL = APP_DATABASE_URL;
  const integrationId = newId();
  const now = new Date();
  const explain = (headline: string) => ({ headline, why_it_matters: "Anyone on the internet can list and read its objects.", what_we_saw: "blockPublicAcls is false", auditor_angle: "CC6.1 asks for logical access restricted to authorised users.", effort: "minutes" });
  const rows = [
    { testId: "AWS-05", severity: "critical", resourceRef: "arn:aws:s3:::customer-exports", explanation: explain("Bucket customer-exports is public") },
    { testId: "AWS-07", severity: "high", resourceRef: "arn:aws:guardduty:ap-south-1:123456789012", explanation: explain("GuardDuty is off in ap-south-1") },
    { testId: "AWS-08", severity: "medium", resourceRef: "arn:aws:rds:ap-south-1:123456789012:db:orders", explanation: null },
  ] as const;
  const ids: string[] = [];
  await withTenant(orgId, async (tx) => {
    await tx.insert(integrations).values({ id: integrationId, orgId, kind: "aws", externalRef: `123456789012-${run}`, status: "active" });
    for (const r of rows) {
      const runId = newId();
      const id = newId();
      ids.push(id);
      await tx.insert(testRuns).values({ id: runId, orgId, integrationId, testId: r.testId, testVersion: 1, status: "fail", startedAt: now, finishedAt: now, summary: {} });
      await tx.insert(findings).values({ id, orgId, testId: r.testId, resourceRef: r.resourceRef, severity: r.severity, status: "open", firstSeenRun: runId, lastSeenRun: runId, explanation: r.explanation, explainedAt: r.explanation ? now : null });
    }
  });
  return ids;
}

test("triage from the keyboard: overview pins the worst finding, the drawer opens from the url, f requests a fix", async ({ browser }) => {
  const page = await (await browser.newContext()).newPage();
  await signIn(page, owner);
  const created = await page.request.post("/api/v1/orgs", { ...write, data: { name: `Triage ${run}`, slug } });
  expect(created.status()).toBe(201);
  const { org } = (await created.json()) as { org: { id: string } };
  const [critical, high] = await seed(org.id);

  // The org's home is the overview: the critical finding is the one loud thing.
  await page.goto(`/${slug}`);
  await expect(page).toHaveURL(new RegExp(`/${slug}/overview$`));
  const pinned = page.getByTestId("pinned-finding");
  await expect(pinned).toContainText("Bucket customer-exports is public");
  await expect(page.getByRole("region", { name: "Also waiting on you" }).getByRole("link", { name: /GuardDuty is off in ap-south-1/ })).toBeVisible();
  await expectAccessible(page, "overview");
  await shoot(page, "overview");
  await page.setViewportSize({ width: 390, height: 844 });
  await expectNoSidewaysScroll(page);
  await page.goto(`/${slug}/findings`);
  await expect(page.getByTestId(`finding-${critical}`)).toBeVisible();
  await expectNoSidewaysScroll(page);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto(`/${slug}/overview`);

  // Findings, keyboard only. Focus has to be visible, which axe doesn't check.
  await page.keyboard.press("Tab");
  await pinned.getByRole("link", { name: "Open finding" }).focus();
  await expect(pinned.getByRole("link", { name: "Open finding" })).toHaveCSS("outline-style", "solid");
  await pinned.getByRole("link", { name: "Open finding" }).click();
  await expect(page).toHaveURL(new RegExp(`/${slug}/findings\\?f=${critical}$`));
  const drawer = page.getByRole("dialog", { name: "Bucket customer-exports is public" });
  await expect(drawer).toBeVisible();
  await expectAccessible(page, "finding drawer");
  await shoot(page, "finding-drawer");
  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();
  await expect(page).toHaveURL(new RegExp(`/${slug}/findings$`));
  await expectAccessible(page, "findings");
  await shoot(page, "findings");

  await page.keyboard.press("j");
  await expect(page.getByTestId(`finding-${high}`)).toHaveAttribute("data-state", "selected");
  await expect(page.getByRole("complementary", { name: "Selected finding" })).toContainText("GuardDuty is off in ap-south-1");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(`f=${high}$`));
  const guardDuty = page.getByRole("dialog", { name: "GuardDuty is off in ap-south-1" });
  await expect(guardDuty).toContainText("This run has no evidence record.");
  await page.keyboard.press("f");
  await expect(guardDuty).toContainText("Fix requested. Assay is drafting it.");

  // The request is idempotent and survives a reload; the url reopens the same drawer.
  await page.reload();
  await expect(page.getByRole("dialog", { name: "GuardDuty is off in ap-south-1" })).toContainText("Fix requested. Assay is drafting it.");
  await page.keyboard.press("Escape");

  // Filters live in the url too.
  await page.getByLabel("Severity", { exact: true }).selectOption("critical");
  await expect(page).toHaveURL(new RegExp(`/${slug}/findings\\?severity=critical$`));
  await expect(page.getByRole("table", { name: "Findings" }).getByRole("row")).toHaveCount(2); // header + one
});
