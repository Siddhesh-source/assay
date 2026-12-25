import { expect, test } from "@playwright/test";
import { expectAccessible, expectNoSidewaysScroll, shoot, signIn } from "./helpers";

test("a visitor can read the landing page, tamper with the sample chain and go to sign in", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Know what your auditor will find before they do.");
  await expectAccessible(page, "landing");
  await shoot(page, "landing");

  const demo = page.getByRole("region", { name: "Try Assay with sample data" });
  await demo.getByRole("button", { name: "Open finding" }).click();
  await expectAccessible(page, "landing demo, finding");
  await demo.getByRole("button", { name: "Approve and open PR" }).click();
  await expect(demo.getByText("Fixed. The check passes.")).toBeVisible();
  await demo.getByRole("button", { name: "Evidence" }).click();
  await expectAccessible(page, "landing demo, evidence");

  await page.getByRole("button", { name: "We tell customers within 24 hours of an incident." }).click();
  await expect(page.getByText("To confirm: how soon do you tell customers about an incident?")).toBeVisible();
  await expectAccessible(page, "landing agents, a claim with no evidence");

  await page.getByLabel("Record 42").fill("Invoices bucket is private: pass");
  await expect(page.getByTestId("sample-41")).toHaveAttribute("data-state", "verified");
  await expect(page.getByTestId("sample-45")).toHaveAttribute("data-state", "broken");
  await expectAccessible(page, "landing with a broken chain");
  await page.getByRole("button", { name: "Put it back" }).click();
  await expect(page.getByText("5 records verified.")).toBeVisible();

  await page.setViewportSize({ width: 360, height: 800 });
  await shoot(page, "landing-phone");
  await expectNoSidewaysScroll(page);
  await page.getByRole("link", { name: "Connect your first system" }).first().click();
  await expect(page).toHaveURL(/\/sign-in$/);
});

test("a visitor with dark mode on gets a readable landing page", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "dark" });
  await page.goto("/");
  await expectAccessible(page, "landing in dark mode");
});

test("Ctrl K goes to a page by typing its name", async ({ page }) => {
  const slug = `keys-${Date.now().toString(36)}`;
  await signIn(page, `${slug}@example.com`);
  await page.request.post("/api/v1/orgs", { headers: { "x-assay-request": "1" }, data: { name: slug, slug } });
  await page.goto(`/${slug}/findings`);
  await expect(page.getByRole("heading", { level: 1, name: "Findings" })).toBeVisible();
  await page.keyboard.press("Control+k");
  await expectAccessible(page, "command menu");
  await page.keyboard.type("evid");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1, name: "Evidence" })).toBeVisible();
});

test("the app fits a phone, with the sections behind a menu", async ({ page }) => {
  const slug = `menu-${Date.now().toString(36)}`;
  await signIn(page, `${slug}@example.com`);
  await page.request.post("/api/v1/orgs", { headers: { "x-assay-request": "1" }, data: { name: slug, slug } });
  await page.setViewportSize({ width: 390, height: 844 });
  for (const [path, heading] of [
    ["overview", "Nothing connected yet."],
    ["setup", "Connect your systems"],
    ["findings", "Findings"],
    ["evidence", "Evidence"],
    ["questionnaires", "Questionnaires"],
    ["settings/members", "Members"],
    ["settings/trust", "Trust page"],
    ["policies", "Policies"],
  ] as const) {
    await page.goto(`/${slug}/${path}`);
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
    await expectNoSidewaysScroll(page);
  }
  await shoot(page, "policies-phone");
  await page.getByRole("button", { name: "Open menu" }).click();
  await expectAccessible(page, "menu on a phone");
  await page.getByRole("dialog").getByRole("link", { name: "Settings" }).click();
  await expect(page.getByRole("heading", { name: "Integrations" })).toBeVisible();
  await expect(page.getByRole("dialog")).toBeHidden();
  await expectNoSidewaysScroll(page);
});
