import { auditLog, chainHeads, closeTenantPool, evidence, integrations, newId, testRuns, withTenant } from "@assay/db";
import { appendEvidence, createDirectoryStorage } from "@assay/ledger";
import { expect, test, type Browser } from "@playwright/test";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { APP_DATABASE_URL, EVIDENCE_DIR } from "./env";
import { emailedLink, expectAccessible, expectNoSidewaysScroll, shoot, signIn } from "./helpers";

const run = Date.now().toString(36);
const owner = `ledger-${run}@example.com`;
const auditor = `auditor-${run}@example.com`;
const slug = `ledger-${run}`;
const write = { headers: { "x-assay-request": "1" } };
const storage = createDirectoryStorage(EVIDENCE_DIR);

test.afterAll(() => closeTenantPool());

/** Six runs written the way test.run writes them, plus a published head at record 3. */
async function seed(orgId: string) {
  process.env.DATABASE_URL = APP_DATABASE_URL;
  const integrationId = newId();
  await withTenant(orgId, (tx) => tx.insert(integrations).values({ id: integrationId, orgId, kind: "aws", externalRef: `210987654321-${run}`, status: "active" }));
  const tests = ["AWS-01", "AWS-05", "AWS-07", "AWS-05", "AWS-08", "AWS-05"] as const;
  for (const [i, testId] of tests.entries()) {
    const at = new Date(Date.now() - (tests.length - i) * 60_000);
    const status = i === 3 ? "fail" : "pass";
    await withTenant(orgId, async (tx) => {
      const runId = newId();
      await tx.insert(testRuns).values({ id: runId, orgId, integrationId, testId, testVersion: 1, status, startedAt: at, finishedAt: at, summary: {} });
      await appendEvidence(tx, { orgId, testRunId: runId, recordedAt: at, payload: { test: testId, status, results: [{ resourceRef: `arn:aws:s3:::bucket-${i + 1}`, status, reason: "seeded" }] } }, storage);
    });
  }
  // withTenant scopes every read to this org (RLS).
  const rows = (await withTenant(orgId, (tx) => tx.select().from(evidence))).sort((a, b) => Number(a.seq - b.seq));
  const third = rows[2];
  if (third) await withTenant(orgId, (tx) => tx.insert(chainHeads).values({ id: newId(), orgId, date: new Date().toISOString().slice(0, 10), seq: third.seq, hash: third.hash }));
  return rows;
}

async function pageFor(browser: Browser, email: string) {
  const page = await (await browser.newContext({ acceptDownloads: true })).newPage();
  await signIn(page, email);
  return page;
}

test("evidence: explore, verify, export; the auditor portal is read-only, audited, and catches tampering", async ({ browser }) => {
  test.setTimeout(180_000);
  const ownerPage = await pageFor(browser, owner);
  const created = await ownerPage.request.post("/api/v1/orgs", { ...write, data: { name: `Ledger ${run}`, slug } });
  expect(created.status()).toBe(201);
  const { org } = (await created.json()) as { org: { id: string } };
  const rows = await seed(org.id);

  // The explorer: newest first, both hashes, the payload through the audited route.
  await ownerPage.goto(`/${slug}/evidence`);
  await expect(ownerPage.getByRole("table", { name: "Evidence records" }).getByRole("row")).toHaveCount(7);
  await expect(ownerPage.getByTestId("record-6")).toContainText("AWS-05");
  await expectAccessible(ownerPage, "evidence explorer");
  await shoot(ownerPage, "evidence");
  await ownerPage.setViewportSize({ width: 390, height: 844 });
  await expectNoSidewaysScroll(ownerPage); // with records: an empty explorer always fits
  await ownerPage.setViewportSize({ width: 1280, height: 720 });
  await ownerPage.getByRole("link", { name: "Open record 4" }).click();
  await expect(ownerPage).toHaveURL(new RegExp(`/${slug}/evidence\\?r=${rows[3]?.id}$`));
  await expect(ownerPage.getByLabel("Payload of record 4")).toContainText('"status": "fail"');
  await expectAccessible(ownerPage, "evidence payload");
  await ownerPage.keyboard.press("Escape");

  // Filters live in the url.
  await ownerPage.getByLabel("Test").selectOption("AWS-05");
  await expect(ownerPage).toHaveURL(new RegExp(`/${slug}/evidence\\?test=AWS-05$`));
  await expect(ownerPage.getByRole("table", { name: "Evidence records" }).getByRole("row")).toHaveCount(4);

  // Verify sweeps the chain.
  await ownerPage.getByRole("button", { name: "Verify" }).click();
  await expect(ownerPage.getByTestId("verify-status")).toHaveText("All 6 records verified. Nothing has changed since it was recorded.");
  await expect(ownerPage.locator("[data-testid^='block-'][data-state='verified']")).toHaveCount(6);

  // Exports of the default range (the last 30 days).
  const csvDownload = ownerPage.waitForEvent("download");
  await ownerPage.getByRole("button", { name: "Export CSV" }).click();
  const csv = await readFile((await (await csvDownload).path()) ?? "", "utf8");
  const lines = csv.replace(/^\uFEFF/, "").trimEnd().split("\r\n");
  expect(lines[0]).toBe("seq,recorded_at,test_id,test_title,criteria,result,hash,prev_hash");
  expect(lines).toHaveLength(7);
  expect(lines[6]).toContain(Buffer.from(rows[5]?.hash ?? []).toString("hex"));
  const pdfDownload = ownerPage.waitForEvent("download");
  await ownerPage.getByRole("button", { name: "Export PDF" }).click();
  const pdf = await readFile((await (await pdfDownload).path()) ?? "");
  expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");

  // Invite an auditor with an end date; they accept.
  const expires = new Date(Date.now() + 14 * 86_400_000).toISOString();
  expect((await ownerPage.request.post(`/api/v1/orgs/${slug}/invites`, { ...write, data: { email: auditor, role: "auditor", accessExpiresAt: expires } })).status()).toBe(201);
  const auditorPage = await pageFor(browser, auditor);
  const token = new URL(await emailedLink(auditor, "/invite/")).pathname.split("/").pop() ?? "";
  expect((await auditorPage.request.post("/api/v1/invites/accept", { ...write, data: { token } })).ok()).toBe(true);

  // Auditors land on the portal.
  await auditorPage.goto(`/${slug}`);
  await expect(auditorPage).toHaveURL(new RegExp(`/audit/${slug}$`));
  await expect(auditorPage.getByRole("heading", { name: "Controls" })).toBeVisible();
  await expect(auditorPage.getByText("You're previewing the auditor portal.")).toHaveCount(0);
  await expectAccessible(auditorPage, "auditor controls");
  await shoot(auditorPage, "auditor-controls");
  await auditorPage.getByRole("link", { name: "Chain heads" }).click();
  await expect(auditorPage.getByRole("table", { name: "Published chain heads" }).getByRole("row")).toHaveCount(2);
  await expectAccessible(auditorPage, "auditor chain heads");

  // Someone changes a stored payload. Verify names the record; the payload viewer refuses it.
  const tampered = rows[3];
  await writeFile(join(EVIDENCE_DIR, tampered?.payloadKey ?? "missing"), '{"test":"AWS-05","status":"pass","results":[]}');
  await auditorPage.getByRole("link", { name: "Evidence", exact: true }).click();
  await expect(auditorPage).toHaveURL(new RegExp(`/audit/${slug}/evidence$`));
  await auditorPage.getByRole("button", { name: "Verify" }).click();
  await expect(auditorPage.getByText("Chain broken at record #4.")).toBeVisible();
  await expect(auditorPage.getByTestId("block-4")).toHaveAttribute("data-state", "broken");
  await expect(auditorPage.getByTestId("block-3")).toHaveAttribute("data-state", "verified");
  await expectAccessible(auditorPage, "auditor chain broken");
  await shoot(auditorPage, "auditor-chain-broken");
  await auditorPage.getByRole("link", { name: "Open record 4" }).click();
  await expect(auditorPage.getByText(/doesn't match its recorded hash/)).toBeVisible();
  await expect(auditorPage.getByLabel("Payload of record 4")).toHaveCount(0);

  // Read-only: the auditor can't write anywhere.
  expect((await auditorPage.request.post(`/api/v1/orgs/${slug}/invites`, { ...write, data: { email: "x@example.com", role: "engineer", accessExpiresAt: null } })).status()).toBe(403);

  // Everything the auditor did is on the record.
  const trail = await withTenant(org.id, (tx) => tx.select({ action: auditLog.action, targetId: auditLog.targetId }).from(auditLog));
  const actions = trail.map((t) => `${t.action} ${t.targetId}`);
  expect(actions).toEqual(expect.arrayContaining([`auditor.request /audit/${slug}`, `auditor.request /audit/${slug}/chain-heads`, `auditor.request /audit/${slug}/evidence`, `auditor.request /api/v1/orgs/${slug}/ledger/verify`, `auditor.request /api/v1/orgs/${slug}/invites`, `evidence.viewed ${tampered?.id}`]));
  expect(trail.filter((t) => t.action === "evidence.exported")).toHaveLength(2);
  expect(trail.filter((t) => t.action === "ledger.verified")).toHaveLength(2);
});
