import { expect, test, type Browser, type Page } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { emailedLink, signIn, signInHere } from "./helpers";

// Screens for review, both themes (the OS preference drives the theme).
const SCREENS = join(import.meta.dirname, "..", "test-results", "screens");

async function shoot(page: Page, name: string) {
  await mkdir(SCREENS, { recursive: true });
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    // Let colour transitions triggered by the theme switch finish before capturing.
    await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished)));
    await page.screenshot({ path: join(SCREENS, `${name}-${scheme}.png`), fullPage: true });
  }
  await page.emulateMedia({ colorScheme: "light" });
}

async function newPage(browser: Browser) {
  const context = await browser.newContext();
  return context.newPage();
}

const run = Date.now().toString(36);
const owner = `owner-${run}@example.com`;
const engineer = `eng-${run}@example.com`;
const stranger = `stranger-${run}@example.com`;
const slug = `acme-${run}`;

test("sign in, create org, invite, accept in a second browser, change role", async ({ browser }) => {
  // 1. Owner signs in with a magic link and creates the org.
  const ownerPage = await newPage(browser);
  await ownerPage.goto("/sign-in");
  await expect(ownerPage.getByRole("heading", { name: "Sign in to Assay" })).toBeVisible();
  await shoot(ownerPage, "sign-in");
  await signInHere(ownerPage, owner);
  await expect(ownerPage).toHaveURL(/\/onboarding\/org$/);

  await ownerPage.getByLabel("Organisation name").fill(`Acme ${run}`);
  await expect(ownerPage.getByLabel("Address")).toHaveValue(slug);
  await expect(ownerPage.getByText(`assay.app/${slug} is available.`)).toBeVisible();
  await ownerPage.getByRole("button", { name: "Create organisation" }).click();
  await expect(ownerPage).toHaveURL(new RegExp(`/${slug}/settings/members$`));
  await expect(ownerPage.getByTestId(`member-${owner}`)).toContainText("Owner");
  await expect(ownerPage.getByText("No pending invites.")).toBeVisible();

  // 2. Someone outside the org gets a 404, not a 403.
  const strangerPage = await newPage(browser);
  await signIn(strangerPage, stranger);
  const denied = await strangerPage.goto(`/${slug}/settings/members`);
  expect(denied?.status()).toBe(404);
  await expect(strangerPage.getByRole("heading", { name: "Not found." })).toBeVisible();

  // 3. Owner invites an engineer.
  await ownerPage.getByRole("button", { name: "Invite people" }).click();
  await ownerPage.getByLabel("Email").fill(engineer);
  await ownerPage.getByLabel("Role").selectOption("engineer");
  await ownerPage.getByRole("button", { name: "Send invite" }).click();
  await expect(ownerPage.getByText(`Invite sent to ${engineer}.`)).toBeVisible();
  await ownerPage.keyboard.press("Escape");
  await expect(ownerPage.getByTestId(`invite-${engineer}`)).toContainText("Engineer");

  // 4. The engineer accepts in a second browser context.
  const engPage = await newPage(browser);
  await engPage.goto(await emailedLink(engineer, "/invite/"));
  await expect(engPage.getByRole("heading", { name: `Join Acme ${run}` })).toBeVisible();
  await engPage.getByRole("link", { name: "Sign in to accept" }).click();
  await signInHere(engPage, engineer);
  await expect(engPage).toHaveURL(/\/invite\//);
  await engPage.getByRole("button", { name: "Accept invite" }).click();
  await expect(engPage).toHaveURL(new RegExp(`/${slug}/settings/members$`));
  await expect(engPage.getByTestId(`member-${engineer}`)).toContainText("Engineer");
  // Engineers can't invite or manage anyone.
  await expect(engPage.getByRole("button", { name: "Invite people" })).toHaveCount(0);
  await expect(engPage.getByRole("button", { name: /^Manage / })).toHaveCount(0);

  // 5. Owner changes the engineer's role to admin.
  await ownerPage.reload();
  await expect(ownerPage.getByText("No pending invites.")).toBeVisible();
  await ownerPage.getByRole("button", { name: `Manage ${engineer}` }).click();
  await ownerPage.getByLabel("Role").selectOption("admin");
  await ownerPage.getByRole("button", { name: "Save role" }).click();
  await expect(ownerPage.getByTestId(`member-${engineer}`)).toContainText("Admin");
  await shoot(ownerPage, "members");

  // The last owner can't be demoted.
  await ownerPage.getByRole("button", { name: `Manage ${owner}` }).click();
  await ownerPage.getByLabel("Role").selectOption("admin");
  await ownerPage.getByRole("button", { name: "Save role" }).click();
  await expect(ownerPage.getByRole("alert")).toContainText("Every organisation needs an owner");
});
