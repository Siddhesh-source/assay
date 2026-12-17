import { expect, test } from "@playwright/test";
import { emailedLink, shoot, signIn } from "./helpers";

const run = Date.now().toString(36);
const owner = `aws-owner-${run}@example.com`;
const engineer = `aws-eng-${run}@example.com`;
const slug = `aws-${run}`;
const write = { headers: { "x-assay-request": "1" } };

test("owner connects AWS: a missing stack shows why, a deployed one verifies; engineers only read", async ({ browser }) => {
  const page = await (await browser.newContext()).newPage();
  await signIn(page, owner);
  expect((await page.request.post("/api/v1/orgs", { ...write, data: { name: `AWS ${run}`, slug } })).status()).toBe(201);

  await page.goto(`/${slug}/settings/integrations`);
  await expect(page.getByText("No AWS accounts yet.")).toBeVisible();

  // An account where the stack was never deployed: verify fails with the reason, the row stays pending.
  await page.getByLabel("Account ID", { exact: true }).fill("9999 9999 9999");
  await page.getByRole("button", { name: "Continue" }).click();
  const externalId = page.locator("code").filter({ hasText: /^[0-9a-f]{64}$/ });
  await expect(externalId).toBeVisible();
  const launch = page.getByRole("link", { name: "Launch stack in AWS" });
  expect(await launch.getAttribute("href")).toContain(`param_ExternalId=${await externalId.textContent()}`);
  await page.getByRole("button", { name: "Verify connection" }).click();
  await expect(page.getByRole("region", { name: /^Step 3/ }).getByRole("alert")).toContainText("AWS refused access to account 999999999999");
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByTestId("aws-999999999999")).toContainText("Waiting for verify");

  // A deployed account verifies.
  await page.getByRole("button", { name: "Connect AWS account" }).click();
  await page.getByLabel("Account ID", { exact: true }).fill("123456789012");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Verify connection" }).click();
  await expect(page.getByText("Connected. Assay can read account 123456789012.")).toBeVisible();
  await page.getByRole("button", { name: "Done" }).click();
  await expect(page.getByTestId("aws-123456789012")).toContainText("Connected");
  await shoot(page, "integrations");

  // GitHub: the install link carries signed state for this org; a tampered callback is refused.
  const github = page.getByRole("region", { name: "GitHub" });
  await expect(github.getByText(/Install the Assay GitHub App/)).toBeVisible();
  const install = await page.request.get(`/api/v1/orgs/${slug}/integrations/github/install`, { maxRedirects: 0 });
  expect(install.status()).toBe(302);
  const target = new URL(install.headers().location ?? "");
  expect(`${target.origin}${target.pathname}`).toBe("https://github.com/apps/assay-e2e/installations/new");
  const state = target.searchParams.get("state") ?? "";
  expect(state.length).toBeGreaterThan(40);
  const forged = await page.request.get(`/api/v1/integrations/github/callback?state=${encodeURIComponent(`${state}x`)}&installation_id=1&code=c`, { maxRedirects: 0 });
  expect(forged.status()).toBe(403);
  const requested = await page.request.get(`/api/v1/integrations/github/callback?state=${encodeURIComponent(state)}&setup_action=request`, { maxRedirects: 0 });
  expect(requested.headers().location).toBe(`/${slug}/settings/integrations?github=requested`);
  await page.goto(`/${slug}/settings/integrations?github=requested`);
  await expect(github.getByRole("status")).toContainText("Install requested");

  // Google Workspace: consent with read-only scopes and signed state; a tampered callback is refused.
  await expect(page.getByRole("region", { name: "Google Workspace" }).getByRole("link", { name: "Connect Google Workspace" })).toBeVisible();
  const consent = await page.request.get(`/api/v1/orgs/${slug}/integrations/google/start`, { maxRedirects: 0 });
  expect(consent.status()).toBe(302);
  const google = new URL(consent.headers().location ?? "");
  expect(`${google.origin}${google.pathname}`).toBe("https://accounts.google.com/o/oauth2/v2/auth");
  expect(google.searchParams.get("client_id")).toBe("e2e-workspace.apps.googleusercontent.com");
  expect(google.searchParams.get("access_type")).toBe("offline");
  expect(google.searchParams.get("scope")?.split(" ").every((s) => s.endsWith(".readonly"))).toBe(true);
  const googleState = google.searchParams.get("state") ?? "";
  expect((await page.request.get(`/api/v1/integrations/google/callback?state=${encodeURIComponent(`${googleState}x`)}&code=c`, { maxRedirects: 0 })).status()).toBe(403);
  const declined = await page.request.get(`/api/v1/integrations/google/callback?state=${encodeURIComponent(googleState)}&error=access_denied`, { maxRedirects: 0 });
  expect(declined.headers().location).toBe(`/${slug}/settings/integrations?google=error&code=declined`);

  // An engineer sees the accounts but can't connect or finish setup.
  expect(
    (await page.request.post(`/api/v1/orgs/${slug}/invites`, { ...write, data: { email: engineer, role: "engineer" } })).status(),
  ).toBe(201);
  const engPage = await (await browser.newContext()).newPage();
  await signIn(engPage, engineer);
  const token = (await emailedLink(engineer, "/invite/")).split("/invite/")[1];
  expect((await engPage.request.post("/api/v1/invites/accept", { ...write, data: { token } })).ok()).toBe(true);
  await engPage.goto(`/${slug}/settings/integrations`);
  await expect(engPage.getByTestId("aws-123456789012")).toContainText("Connected");
  await expect(engPage.getByRole("button", { name: "Connect AWS account" })).toHaveCount(0);
  await expect(engPage.getByRole("button", { name: /^Finish connecting/ })).toHaveCount(0);
  await expect(engPage.getByText("No GitHub organisation yet. An owner or admin can install the GitHub App.")).toBeVisible();
  expect((await engPage.request.get(`/api/v1/orgs/${slug}/integrations/github/install`, { maxRedirects: 0 })).status()).toBe(403);
  await expect(engPage.getByText("No Google Workspace yet. An owner or admin can connect it.")).toBeVisible();
  expect((await engPage.request.get(`/api/v1/orgs/${slug}/integrations/google/start`, { maxRedirects: 0 })).status()).toBe(403);
  expect((await engPage.request.post(`/api/v1/orgs/${slug}/integrations/aws`, { ...write, data: { accountId: "111111111111" } })).status()).toBe(403);
});
