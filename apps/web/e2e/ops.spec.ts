import { newId } from "@assay/db";
import { createBoss, deadLetterOf, QUEUES, sendJob } from "@assay/db/queue";
import { expect, test } from "@playwright/test";
import { APP_DATABASE_URL, OPS_EMAIL } from "./env";
import { shoot, signIn } from "./helpers";

const write = { headers: { "x-assay-request": "1" } };

/** A real dead letter: agent.explain fails every attempt, as a broken model call would. */
async function deadLetteredJob() {
  const boss = createBoss(APP_DATABASE_URL, "client");
  await boss.start();
  try {
    await boss.updateQueue("agent.explain", { retryDelay: 0, retryBackoff: false });
    const payload = { orgId: newId(), findingId: newId() };
    await sendJob(boss, "agent.explain", payload);
    for (let attempt = 0; attempt <= QUEUES["agent.explain"].retryLimit; attempt++) {
      const [job] = await boss.fetch("agent.explain");
      await boss.fail("agent.explain", job?.id ?? "", { message: "Model gateway timed out after 30 s." });
    }
    const [dead] = await boss.findJobs(deadLetterOf("agent.explain"), { data: { findingId: payload.findingId } });
    return { deadId: dead?.id ?? "", payload };
  } finally {
    await boss.stop({ graceful: false });
  }
}

test.setTimeout(120_000);

test("staff see a dead-lettered job with its error and retry it; nobody else can find /ops", async ({ browser }) => {
  const { deadId, payload } = await deadLetteredJob();
  expect(deadId).not.toBe("");

  const anon = await (await browser.newContext()).newPage();
  expect((await anon.goto("/ops"))?.status()).toBe(404);

  const someone = await (await browser.newContext()).newPage();
  await signIn(someone, `not-staff-${Date.now()}@example.com`);
  expect((await someone.goto("/ops"))?.status()).toBe(404);
  expect((await someone.goto("/ops/evals"))?.status()).toBe(404);
  const denied = await someone.request.post("/api/v1/ops/jobs/retry", { ...write, data: { queue: "agent.explain", id: deadId } });
  expect(denied.status()).toBe(404);

  const staff = await (await browser.newContext()).newPage();
  await signIn(staff, OPS_EMAIL);
  await staff.goto("/ops");
  const row = staff.getByTestId(`dead-${deadId}`);
  // Visible, not just present: streamed content sits hidden until it replaces the loading skeleton.
  await expect(row).toBeVisible();
  await expect(row).toContainText("agent.explain");
  await expect(row).toContainText("Model gateway timed out after 30 s.");
  await expect(row).toContainText(`findingId=${payload.findingId}`);
  await expect(staff.getByTestId("queue-agent.explain")).toContainText("1");
  await shoot(staff, "ops");

  await row.getByRole("button", { name: /^Retry agent\.explain/ }).click();
  await expect(staff.getByText("Sent agent.explain back to its queue.")).toBeVisible();
  await expect(row).toHaveCount(0);
  await expect(staff.getByText("No dead-lettered jobs.")).toBeVisible();

  await staff.getByRole("link", { name: "Agent evals" }).click();
  await expect(staff.getByRole("heading", { name: "Agent evals" })).toBeVisible();
  await expect(staff.getByTestId(/^eval-.*-explain$/).first()).toContainText("Valid, nothing invented");
  await shoot(staff, "ops-evals");
});
