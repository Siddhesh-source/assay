import { closeTenantPool, integrations, newId, testRuns, withTenant } from "@assay/db";
import { expect, test } from "@playwright/test";
import { APP_DATABASE_URL } from "./env";
import { expectAccessible, shoot, signIn } from "./helpers";

const run = Date.now().toString(36);
const slug = `trust-${run}`;
const write = { headers: { "x-assay-request": "1" } };

test.afterAll(() => closeTenantPool());

/** One passing and one failing check, as the worker records them. */
async function checksRan(orgId: string) {
  process.env.DATABASE_URL = APP_DATABASE_URL;
  await withTenant(orgId, async (tx) => {
    const integrationId = newId();
    const at = new Date("2026-12-21T09:00:00Z");
    await tx.insert(integrations).values({ id: integrationId, orgId, kind: "aws", externalRef: newId(), status: "active" });
    await tx.insert(testRuns).values((["AWS-08", "AWS-05"] as const).map((testId, i) => ({ id: newId(), orgId, integrationId, testId, testVersion: 1, status: i ? ("fail" as const) : ("pass" as const), startedAt: at, finishedAt: at, summary: {} })));
  });
}

test("publish a trust page, let a buyer ask for the report, then take it down", async ({ page, browser }) => {
  await signIn(page, `trust-${run}@example.com`);
  const created = await page.request.post("/api/v1/orgs", { ...write, data: { name: `Trust ${run}`, slug } });
  const { org } = (await created.json()) as { org: { id: string } };
  await checksRan(org.id);

  const visitor = await (await browser.newContext({ viewport: { width: 360, height: 740 } })).newPage();
  expect((await visitor.goto(`/trust/${slug}`))?.status()).toBe(404);

  await page.goto(`/${slug}/settings/trust`);
  await page.getByLabel("Headline").fill("Your data, looked after.");
  await page.getByLabel("Introduction").fill("We check our own controls every hour and show you the result.");
  for (const name of [/Passing controls/, /Last checked time/, /Report requests/]) await page.getByRole("checkbox", { name }).check();
  await page.getByRole("button", { name: "Publish" }).click();
  await expect(page.getByRole("link", { name: `/trust/${slug}` })).toBeVisible();

  // The 404 above was cached too: publishing must replace it at once.
  expect((await visitor.goto(`/trust/${slug}`))?.status()).toBe(200);
  await expect(visitor.getByRole("heading", { level: 1 })).toHaveText("Your data, looked after.");
  await expect(visitor.getByText("1 of 2 checks passing")).toBeVisible();
  await expect(visitor.getByText(/^Last checked 21 Dec, 09:00 UTC/)).toBeVisible();
  await expect(visitor.getByText("Policies in force")).toHaveCount(0);
  expect(await visitor.content()).not.toContain("AWS-05");
  expect(await visitor.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await expectAccessible(visitor, "trust page at 360 px");
  await shoot(visitor, "trust-mobile");

  // The data comes from cache (two more checks don't show yet), and the TDD's bar is under a second.
  await checksRan(org.id);
  await visitor.goto(`/trust/${slug}`);
  await expect(visitor.getByText("1 of 2 checks passing")).toBeVisible();
  expect(await visitor.evaluate(() => performance.getEntriesByType("navigation")[0]?.duration ?? Infinity)).toBeLessThan(1000);

  await visitor.getByLabel("Your name").fill("Dana");
  await visitor.getByLabel("Company").fill("Globex");
  await visitor.getByLabel("Work email").fill("dana@globex.example");
  await visitor.getByRole("button", { name: "Request the report" }).click();
  await expect(visitor.getByText(/has your request/)).toBeVisible();

  await page.reload();
  await expect(page.getByRole("table", { name: "Report requests" })).toContainText("dana@globex.example");
  await expectAccessible(page, "trust settings");
  await shoot(page, "trust-settings");
  const nav = await page.getByRole("navigation", { name: "Organisation" }).boundingBox();
  const email = await page.getByTitle(`trust-${run}@example.com`).boundingBox();
  expect((nav?.x ?? 0) + (nav?.width ?? 0), "nav runs into the email").toBeLessThanOrEqual(email?.x ?? 0);
  await page.setViewportSize({ width: 1024, height: 768 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1024);
  await visitor.setViewportSize({ width: 1440, height: 900 });
  await visitor.goto(`/trust/${slug}`);
  await shoot(visitor, "trust-desktop");

  await page.getByRole("button", { name: "Unpublish" }).click();
  await expect(page.getByText("The page is no longer public.")).toBeVisible();
  expect((await visitor.goto(`/trust/${slug}`))?.status()).toBe(404);
  expect((await visitor.request.post(`/api/v1/trust/${slug}/requests`, { ...write, data: { name: "D", company: "G", email: "d@g.example" } })).status()).toBe(404);
});
