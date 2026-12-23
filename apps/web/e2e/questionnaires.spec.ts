import { auditLog, closeTenantPool, documents, questionnaireAnswers, withTenant } from "@assay/db";
import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { APP_DATABASE_URL } from "./env";
import { expectAccessible, shoot, signIn } from "./helpers";

const run = Date.now().toString(36);
const slug = `quest-${run}`;
const write = { headers: { "x-assay-request": "1" } };

test.afterAll(() => closeTenantPool());

/** What agent.questionnaire leaves: a ready answer, an unsure one and one the sources don't settle. */
async function agentAnswers(orgId: string) {
  process.env.DATABASE_URL = APP_DATABASE_URL;
  const citations = [{ id: "P1", summary: "Everyone uses MFA.", source: { kind: "policy", policyKey: "access-control", title: "Access Control Policy", version: 1, heading: "Authentication" } }];
  const set = [
    { status: "ready", answer: "yes", body: "Everyone signs in with MFA.", citations, confidence: 0.95 },
    { status: "needs_review", answer: "yes", body: "Backups run daily.", citations, confidence: 0.5, reviewReason: "The agent's confidence is 50%, under the 70% needed." },
    { status: "needs_review", answer: "unknown", body: "No source mentions insurance.", confidence: 0.9, reviewReason: "The sources don't settle this question." },
  ] as const;
  await withTenant(orgId, async (tx) => {
    for (const row of await tx.select().from(questionnaireAnswers)) {
      const values = set[row.position - 1];
      if (values) await tx.insert(questionnaireAnswers).values({ ...row, ...values }).onConflictDoUpdate({ target: questionnaireAnswers.id, set: values });
    }
    await tx.update(documents).set({ status: "draft" });
  });
}

test("import a CSV, settle what needs a person, then export with sources", async ({ page }) => {
  await signIn(page, `quest-${run}@example.com`);
  const created = await page.request.post("/api/v1/orgs", { ...write, data: { name: `Quest ${run}`, slug } });
  expect(created.status()).toBe(201);
  const { org } = (await created.json()) as { org: { id: string } };

  await page.goto(`/${slug}/questionnaires`);
  await expect(page.getByText("No questionnaires yet.")).toBeVisible();
  await expectAccessible(page, "questionnaires");
  await page.getByLabel("Or upload a CSV").setInputFiles({ name: "Globex review.csv", mimeType: "text/csv", buffer: Buffer.from("ID,Question\n1,Is MFA on?\n2,Are backups on?\n3,Cyber insurance?\n") });
  await expect(page.getByLabel("Name")).toHaveValue("Globex review");
  await page.getByRole("button", { name: "Answer with AI" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Globex review");
  await expect(page.getByRole("status").filter({ hasText: "Answering 0 of 3" })).toBeVisible();

  const id = page.url().split("/").at(-1) ?? "";
  const exportUrl = `/api/v1/orgs/${slug}/questionnaires/${id}/export`;
  await agentAnswers(org.id);
  await page.reload();
  await expect(page.getByTestId("question-2")).toContainText("Why it needs you: The agent's confidence is 50%");
  await expect(page.getByRole("link", { name: "Export CSV" })).toHaveCount(0);
  expect((await page.request.get(exportUrl)).status()).toBe(409);
  await expectAccessible(page, "questionnaire review");
  await shoot(page, "questionnaire-review");

  await page.getByRole("button", { name: "Accept answer 2" }).click();
  await expect(page.getByTestId("question-2")).toHaveCount(0);
  await page.getByRole("button", { name: "Answer question 3" }).click();
  await page.getByLabel("Answer", { exact: true }).selectOption("no");
  await page.getByLabel("Details").fill("Not yet; planned for next year.");
  await expectAccessible(page, "questionnaire editing");
  await page.getByRole("button", { name: "Save and approve" }).click();

  const link = page.getByRole("link", { name: "Export CSV" });
  await expect(link).toBeVisible();
  const [download] = await Promise.all([page.waitForEvent("download"), link.click()]);
  expect(download.suggestedFilename()).toBe("globex-review.csv");
  const csv = await readFile(await download.path(), "utf8");
  expect(csv).toContain('1,Is MFA on?,Yes,Everyone signs in with MFA.,"Access Control Policy v1, Authentication"');
  expect(csv).toContain("3,Cyber insurance?,No,Not yet; planned for next year.,Answered by a person");

  const actions = (await withTenant(org.id, (tx) => tx.select({ action: auditLog.action }).from(auditLog))).map((a) => a.action);
  expect(actions).toEqual(expect.arrayContaining(["questionnaire.created", "questionnaire.answer_reviewed", "questionnaire.exported"]));
  await page.goto(`/${slug}/questionnaires`);
  await expect(page.getByText("Ready to export")).toBeVisible();
  await shoot(page, "questionnaires");
});
