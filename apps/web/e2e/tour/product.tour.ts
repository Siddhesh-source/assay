import { closeTenantPool, findOrgBySlug } from "@assay/db";
import { expect, test, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { mkdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { APP_DATABASE_URL, EVIDENCE_DIR, OPS_EMAIL } from "../env";
import { signIn, signInHere } from "../helpers";
import { answerQuestions, explainAndFix, firstScan } from "./story";

const ROOT = join(import.meta.dirname, "../../../..");
const OUT = join(ROOT, "screenshots");
const OWNER = "alex@northwind.example";
const DEMO = "northwind-demo";

let n = 0;
/** Saves the next numbered screen in light and dark. `full`: the whole page, not just the window. */
async function snap(page: Page, name: string, full = false) {
  n += 1;
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished)));
    await page.screenshot({ path: join(OUT, colorScheme, `${String(n).padStart(2, "0")}-${name}.png`), fullPage: full });
  }
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
}

test.afterAll(() => closeTenantPool());

test("the whole product, from sign-up to audit", async ({ page, browser }) => {
  process.env.DATABASE_URL = APP_DATABASE_URL;
  await rm(OUT, { recursive: true, force: true });
  await mkdir(OUT, { recursive: true });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  const open = async (path: string, heading: string | RegExp) => {
    await page.goto(path);
    await expect(page.getByRole("heading", { name: heading }).first()).toBeVisible();
  };

  // 0. What a visitor sees.
  await open("/", "Know what your auditor will find before they do.");
  await snap(page, "landing", true);

  // 1. Sign up, connect, first scan.
  await page.goto("/sign-in");
  await expect(page.getByRole("heading", { name: "Sign in to Assay" })).toBeVisible();
  await snap(page, "sign-in");
  await signInHere(page, OWNER);
  await page.getByLabel("Organisation name").fill("Northwind");
  await expect(page.getByText("assay.app/northwind is available.")).toBeVisible();
  await snap(page, "create-organisation");
  await page.getByRole("button", { name: "Create organisation" }).click();
  await expect(page.getByRole("heading", { name: "Connect your systems" })).toBeVisible();
  await snap(page, "connect-systems", true);
  await page.getByLabel("Account ID", { exact: true }).fill("123456789012");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("button", { name: "Verify connection" })).toBeVisible();
  await snap(page, "connect-aws", true);
  await page.getByRole("button", { name: "Verify connection" }).click();
  await expect(page.getByText("Connected, scanning")).toBeVisible();
  await snap(page, "first-scan-running", true);
  await firstScan((await findOrgBySlug("northwind"))?.id ?? "");
  await expect(page.getByText("8 of 8 checked")).toBeVisible();
  await snap(page, "first-scan-results", true);

  // 2. Two weeks later: the demo organisation, filled through the product's own code.
  execFileSync(process.execPath, ["--import", "tsx", "src/seed/cli.ts", OWNER], {
    cwd: join(ROOT, "apps/worker"),
    env: { ...process.env, NODE_ENV: "development", DATABASE_URL: APP_DATABASE_URL, ASSAY_EVIDENCE_DIR: EVIDENCE_DIR, AI_BASE_URL: "", AI_API_KEY: "" },
    stdio: "inherit",
  });
  const orgId = (await findOrgBySlug(DEMO))?.id ?? "";
  const findingId = await explainAndFix(orgId);
  const { members } = (await (await page.request.get(`/api/v1/orgs/${DEMO}/members`)).json()) as { members: { userId: string; email: string }[] };
  const questionnaireId = await answerQuestions(orgId, members.find((m) => m.email === OWNER)?.userId ?? "");

  await open(`/${DEMO}/overview`, "3 of 8 checks need work");
  await snap(page, "overview", true);
  await open(`/${DEMO}/findings`, "Findings");
  await snap(page, "findings");
  await page.goto(`/${DEMO}/findings?f=${findingId}`);
  const drawer = page.getByRole("dialog");
  await expect(drawer).toBeVisible();
  await snap(page, "finding-explained");
  await drawer.getByRole("tab", { name: "Proposed fix" }).click();
  await expect(drawer.getByRole("table", { name: "Changes to infra/s3.tf" })).toBeVisible();
  await snap(page, "proposed-fix");

  // 3. Evidence.
  await open(`/${DEMO}/evidence`, "Evidence");
  await snap(page, "evidence");
  await page.getByRole("button", { name: "Verify" }).click();
  await expect(page.getByTestId("verify-status")).toContainText("records verified");
  await snap(page, "evidence-verified");
  await page.getByRole("link", { name: /^Open record/ }).first().click();
  await expect(page.getByLabel(/^Payload of record/)).toBeVisible();
  await snap(page, "evidence-record");

  // 4. Policies and questionnaires.
  await open(`/${DEMO}/policies`, "Policies");
  await snap(page, "policies");
  await open(`/${DEMO}/policies/incident-response`, /Incident Response/);
  await snap(page, "policy-draft");
  await open(`/${DEMO}/questionnaires`, "Questionnaires");
  await snap(page, "questionnaires");
  await open(`/${DEMO}/questionnaires/${questionnaireId}`, "Globex vendor review");
  await snap(page, "questionnaire-review", true);

  // 5. Settings.
  await open(`/${DEMO}/settings/integrations`, "Integrations");
  await snap(page, "integrations", true);
  await open(`/${DEMO}/settings/members`, "Members");
  await snap(page, "members");
  await open(`/${DEMO}/settings/trust`, /Trust page/);
  await snap(page, "trust-settings", true);

  // 6. What a buyer and an auditor see.
  await open(`/trust/${DEMO}`, "Your data, looked after.");
  await snap(page, "trust-page", true);
  const phone = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await phone.goto(`/trust/${DEMO}`);
  await snap(phone, "trust-page-phone", true);
  await open(`/audit/${DEMO}`, "Controls");
  await snap(page, "auditor-controls");
  await open(`/audit/${DEMO}/chain-heads`, "Chain heads");
  await snap(page, "auditor-chain-heads");

  // 7. Running Assay itself.
  const staff = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  await signIn(staff, OPS_EMAIL);
  await staff.goto("/ops");
  await expect(staff.getByRole("heading", { level: 1 })).toBeVisible();
  await snap(staff, "ops-queues");
  await staff.goto("/ops/evals");
  await expect(staff.getByRole("heading", { level: 1 })).toBeVisible();
  await snap(staff, "ops-agent-evals");
});
