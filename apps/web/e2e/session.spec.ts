import { ageSessions } from "@assay/db/testing";
import { expect, test, type Page } from "@playwright/test";
import { APP_DATABASE_URL } from "./env";
import { emailedLink, expectAccessible, shoot, signIn, signInHere } from "./helpers";

const run = Date.now().toString(36);
const slug = `session-${run}`;
const email = `session-${run}@example.com`;
const write = { headers: { "x-assay-request": "1" } };

async function invite(page: Page, to: string) {
  await page.getByRole("button", { name: "Invite people" }).click();
  await page.getByLabel("Email", { exact: true }).fill(to);
  await page.getByRole("button", { name: "Send invite" }).click();
}

test("a session is private to the browser, needs renewing for sensitive changes, and expires", async ({ page, context }) => {
  await signIn(page, email);
  await page.request.post("/api/v1/orgs", { ...write, data: { name: `Session ${run}`, slug } });
  const cookie = (await context.cookies()).find((c) => c.name.includes("session_token"));
  expect(cookie).toMatchObject({ httpOnly: true, secure: true, sameSite: "Lax" });

  // Ten minutes after signing in, inviting someone asks for a fresh sign-in and then works.
  expect(await ageSessions(APP_DATABASE_URL, email, "signed in", 11 * 60)).toBe(1);
  await page.goto(`/${slug}/settings/members`);
  await invite(page, `new-${run}@example.com`);
  const again = page.getByRole("button", { name: "Sign in again" });
  await expect(again).toBeVisible();
  await expectAccessible(page, "sign in again");
  await shoot(page, "members-sign-in-again");
  await again.click();
  await expect(page).toHaveURL(/\/sign-in\?next=/);
  await signInHere(page, email);
  await expect(page).toHaveURL(new RegExp(`/${slug}/settings/members$`));
  await invite(page, `new-${run}@example.com`);
  await expect(page.getByText(`Invite sent to new-${run}@example.com.`)).toBeVisible();
  await emailedLink(`new-${run}@example.com`, "/invite/");

  // An expired session is over for pages and the API alike.
  expect(await ageSessions(APP_DATABASE_URL, email, "expired", 1)).toBe(1);
  expect((await page.request.get(`/api/v1/orgs/${slug}/members`)).status()).toBe(401);
  await page.goto(`/${slug}/overview`);
  await expect(page).toHaveURL(/\/sign-in\?next=/);
});
