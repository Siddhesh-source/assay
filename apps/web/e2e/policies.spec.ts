import { auditLog, closeTenantPool, documents, withTenant } from "@assay/db";
import { expect, test } from "@playwright/test";
import { APP_DATABASE_URL } from "./env";
import { expectAccessible, shoot, signIn } from "./helpers";

const run = Date.now().toString(36);
const owner = `policy-${run}@example.com`;
const slug = `policy-${run}`;
const write = { headers: { "x-assay-request": "1" } };

test.afterAll(() => closeTenantPool());

/**
 * What agent.policy leaves on the drafting version: cited sections and one question for the owner.
 * The org is new and has only this one document, so the update needs no filter beyond the tenant.
 */
async function agentDrafts(orgId: string) {
  process.env.DATABASE_URL = APP_DATABASE_URL;
  await withTenant(orgId, (tx) =>
    tx
      .update(documents)
      .set({
        status: "draft",
        sections: [
          { heading: "Purpose and scope", body_md: "This policy covers the production databases of a 12-person team [E1]." },
          { heading: "Backups", body_md: "Automated database backups are on and kept for 14 days [E2]." },
          { heading: "Restore testing", body_md: "Restores are tested [OWNER TO CONFIRM: how often do you test a restore?]." },
          { heading: "Recovery objectives", body_md: "- Recovery point: one day of data at most [E2].\n- Recovery time: **one business day**." },
        ],
        citations: [
          { id: "E1", summary: "Company profile entered by the owner: 12 people; stack: AWS, GitHub.", source: { kind: "profile" } },
          { id: "E2", summary: 'AWS-08 "RDS automated backups on" passed on 2 of 2 resources in the latest automated check (2026-12-16). Observed: backupRetentionPeriod=14', source: { kind: "test", testId: "AWS-08", status: "pass", evidenceId: null, seq: null } },
        ],
        openQuestions: ["how often do you test a restore?"],
      }),
  );
}

test("profile, draft, answer the open question, approve, and read it in the auditor portal", async ({ browser }) => {
  const page = await (await browser.newContext()).newPage();
  await signIn(page, owner);
  const created = await page.request.post("/api/v1/orgs", { ...write, data: { name: `Policy ${run}`, slug } });
  expect(created.status()).toBe(201);
  const { org } = (await created.json()) as { org: { id: string } };

  await page.goto(`/${slug}/policies`);
  await expect(page.getByText("No policies drafted yet.")).toBeVisible();
  await expect(page.getByTestId("policies-summary")).toHaveText("0 of 12 approved");
  await page.getByLabel("People").fill("12");
  await page.getByLabel("Stack").fill("AWS, GitHub");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Profile saved" })).toBeVisible();
  await expectAccessible(page, "policies");
  await shoot(page, "policies");

  await page.getByRole("button", { name: "Draft Backup and Disaster Recovery Policy" }).click();
  await expect(page.getByTestId("policy-business-continuity")).toContainText("Drafting…");

  await agentDrafts(org.id);
  await page.getByRole("link", { name: "Backup and Disaster Recovery Policy" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Backup and Disaster Recovery Policy");
  const approve = page.getByRole("button", { name: "Approve version 1" });
  await expect(approve).toBeDisabled();
  await expect(page.getByText("Answer the open question first.")).toBeVisible();
  await expect(page.getByTestId("open-questions")).toContainText("how often do you test a restore?");
  await expect(page.getByRole("link", { name: /^E2: AWS-08/ }).first()).toBeVisible();
  await expectAccessible(page, "policy editor");
  await shoot(page, "policy-editor");

  await page.getByRole("button", { name: "Edit" }).click();
  await page.getByLabel("Restore testing (markdown)").fill("We test a restore every quarter and record the result.");
  await expect(page.getByRole("region", { name: "Restore testing preview" })).toContainText("every quarter");
  await expectAccessible(page, "policy editing");
  await page.getByRole("button", { name: "Save as version 2" }).click();
  await expect(page.getByRole("button", { name: "Approve version 2" })).toBeEnabled();
  await page.getByRole("button", { name: "Approve version 2" }).click();
  await expect(page.getByText(new RegExp(`Approved .* by ${owner}`))).toBeVisible();

  const acceptance = page.getByTestId("policy-acceptance");
  await expect(acceptance).toContainText("Accepted by 0 of 1.");
  await page.getByRole("button", { name: "I've read and accept this policy" }).click();
  await expect(acceptance).toContainText("You accepted version 2");
  await expect(acceptance).toContainText("Accepted by 1 of 1.");
  await expectAccessible(page, "policy accepted");
  await shoot(page, "policy-accepted");

  const actions = (await withTenant(org.id, (tx) => tx.select({ action: auditLog.action }).from(auditLog))).map((a) => a.action);
  expect(actions).toEqual(expect.arrayContaining(["profile.updated", "policy.draft_requested", "policy.edited", "policy.approved", "policy.accepted"]));

  await page.goto(`/audit/${slug}/policies`);
  await expect(page.getByTestId("portal-policy-business-continuity")).toContainText("v2 approved");
  await expect(page.getByRole("table", { name: "Approved policies" }).getByRole("row")).toHaveCount(2);
  await page.getByRole("link", { name: "Backup and Disaster Recovery Policy" }).click();
  await expect(page.getByTestId("portal-policy-approval")).toContainText(`Version 2, approved`);
  await expect(page.getByText("We test a restore every quarter and record the result.")).toBeVisible();
  await expect(page.getByRole("button", { name: /Edit|Approve/ })).toHaveCount(0);
  await expectAccessible(page, "portal policy");
  await shoot(page, "portal-policy");
});
