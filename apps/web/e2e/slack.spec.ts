import { closeTenantPool, slackChannels, withTenant } from "@assay/db";
import { expect, test } from "@playwright/test";
import { APP_DATABASE_URL } from "./env";
import { expectAccessible, shoot, signIn } from "./helpers";

const run = Date.now().toString(36);
const slug = `slack-${run}`;
const write = { headers: { "x-assay-request": "1" } };
const HOOK = `https://hooks.slack.com/services/${["T00000000", "B00000000", "X".repeat(24)].join("/")}`;

test.afterAll(() => closeTenantPool());

test("connect a Slack channel, see it fail and disconnect it", async ({ page }) => {
  await signIn(page, `slack-${run}@example.com`);
  const created = await page.request.post("/api/v1/orgs", { ...write, data: { name: `Slack ${run}`, slug } });
  const { org } = (await created.json()) as { org: { id: string } };

  await page.goto(`/${slug}/settings/integrations`);
  await page.getByLabel("Incoming webhook URL").fill("https://hooks.slack.com.evil.example/services/T0/B0/x");
  await page.getByLabel("Channel name").fill("#security");
  await page.getByLabel("Time zone").selectOption("Asia/Tokyo");
  await page.getByRole("button", { name: "Save and send a test" }).click();
  await expect(page.getByText(/Paste the webhook URL from Slack/)).toBeVisible();

  await page.getByLabel("Incoming webhook URL").fill(HOOK);
  await page.getByRole("button", { name: "Save and send a test" }).click();
  const channel = page.getByTestId("slack-channel");
  await expect(channel).toContainText("Checking…");
  await expect(channel).toContainText("Asia/Tokyo");
  expect(await page.content()).not.toContain("XXXXXXXX");

  // What the worker records when Slack refuses the webhook. The org is new, so this is its only channel.
  process.env.DATABASE_URL = APP_DATABASE_URL;
  await withTenant(org.id, (tx) => tx.update(slackChannels).set({ status: "error", lastError: "Slack no longer accepts this webhook." }));
  await page.reload();
  await expect(channel).toContainText("Reconnect needed");
  await expectAccessible(page, "integrations with Slack");
  await shoot(page, "slack");

  await page.getByRole("button", { name: "Disconnect Slack" }).click();
  await expect(page.getByLabel("Incoming webhook URL")).toBeVisible();
  await expect(channel).toHaveCount(0);
});
