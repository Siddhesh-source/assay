import { auditLog, chainHeads, closeTenantPool, documents, integrations, newId, orgs, testRuns, users, withTenant } from "@assay/db";
import { startTestDatabase, type TestDatabase } from "@assay/db/testing";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getPublicTrust, getTrustSettings, listReportRequests, ReportRequestInput, requestReport, saveTrustSettings, type TrustSettings } from "./index";

let testDb: TestDatabase;
beforeAll(async () => {
  testDb = await startTestDatabase();
  process.env.DATABASE_URL = testDb.appUrl;
});
afterAll(async () => {
  await closeTenantPool();
  await testDb?.stop();
});

const ALL: TrustSettings = { published: true, headline: "", intro: "We keep data safe.", showControls: true, showLastVerified: true, showPolicies: true, acceptRequests: true };

async function seed(settings?: Partial<TrustSettings>) {
  const orgId = newId();
  const slug = `acme-${orgId.slice(-12)}`;
  const actor = { userId: newId(), role: "owner" as const };
  await testDb.db.insert(orgs).values({ id: orgId, name: "Acme", slug });
  await testDb.db.insert(users).values({ id: actor.userId, email: `${actor.userId}@example.com`, name: "Neha" });
  await withTenant(orgId, async (tx) => {
    const integrationId = newId();
    await tx.insert(integrations).values({ id: integrationId, orgId, kind: "aws", externalRef: newId(), status: "active" });
    const run = (testId: string, status: "pass" | "fail" | "not_applicable", at: string) => ({ id: newId(), orgId, integrationId, testId, testVersion: 1, status, startedAt: new Date(at), finishedAt: new Date(at), summary: { secret: "bucket-name" } });
    await tx.insert(testRuns).values([run("AWS-08", "pass", "2026-12-20T00:00:00Z"), run("AWS-05", "fail", "2026-12-21T00:00:00Z"), run("AWS-01", "not_applicable", "2026-12-22T00:00:00Z")]);
    await tx.insert(chainHeads).values({ id: newId(), orgId, date: "2026-12-21", seq: 9n, hash: Buffer.alloc(32, 2) });
    const policy = { orgId, kind: "policy" as const, body: "", version: 1 };
    await tx.insert(documents).values([
      { ...policy, id: newId(), policyKey: "access-control", title: "Access Control Policy", status: "approved" },
      { ...policy, id: newId(), policyKey: "encryption", title: "Encryption Policy", status: "draft" },
    ]);
  });
  if (settings) await saveTrustSettings({ orgId, actor, settings: { ...ALL, ...settings } });
  return { orgId, slug, actor };
}
const ask = (over: object = {}) => ReportRequestInput.parse({ name: "Dana", email: "Dana@Globex.example", company: "Globex", ...over });

describe("the public page", () => {
  it("doesn't exist until published, and an unknown org looks the same", async () => {
    const never = await seed();
    const off = await seed({ published: false });
    for (const slug of [never.slug, off.slug, "no-such-org"]) expect(await getPublicTrust(slug)).toBeNull();
    expect(await getTrustSettings(never.orgId)).toMatchObject({ published: false, showControls: false, acceptRequests: false });
  });

  it("shows only what is switched on", async () => {
    const { slug } = await seed({ showControls: false, showLastVerified: false, showPolicies: false, acceptRequests: false, headline: "Safe by default" });
    expect(await getPublicTrust(slug)).toEqual({ name: "Acme", slug, headline: "Safe by default", intro: "We keep data safe.", controls: null, verified: null, policies: null, acceptRequests: false });
  });

  it("names what passes, only counts what fails, and lists approved policies", async () => {
    const { slug } = await seed({});
    const page = await getPublicTrust(slug);
    expect(page?.controls).toEqual({ passing: [{ id: "AWS-08", title: expect.any(String) as string }], total: 2 });
    expect(page?.verified).toEqual({ lastCheckedAt: "2026-12-21T00:00:00.000Z", chainHead: { date: "2026-12-21", seq: "9", hash: "02".repeat(32) } });
    expect(page?.policies).toEqual(["Access Control Policy"]);
    expect(page?.headline).toBe("Security at Acme");
    expect(JSON.stringify(page)).not.toMatch(/AWS-05|bucket-name|Encryption Policy/);
  });

  it("is changed by owners and admins only, on the record", async () => {
    const { orgId, actor } = await seed({});
    await expect(saveTrustSettings({ orgId, actor: { ...actor, role: "engineer" }, settings: ALL })).rejects.toMatchObject({ code: "forbidden" });
    const rows = await withTenant(orgId, (tx) => tx.select().from(auditLog).where(eq(auditLog.action, "trust_page.updated")));
    expect(rows).toHaveLength(1);
    expect(JSON.stringify(rows)).toContain('"published":true');
  });
});

describe("report requests", () => {
  it("are kept once a day per address; bots get the same answer and leave nothing", async () => {
    const { orgId, slug } = await seed({});
    expect(await requestReport(slug, ask())).toMatchObject({ orgId });
    expect(await requestReport(slug, ask({ name: "Again" }))).toBeNull();
    expect(await requestReport(slug, ask({ email: "bot@spam.example", website: "http://spam" }))).toBeNull();
    expect(await listReportRequests(orgId)).toEqual([expect.objectContaining({ name: "Dana", email: "dana@globex.example", company: "Globex", message: "" })]);
    expect(await requestReport(slug, ask(), new Date(Date.now() + 25 * 3_600_000))).not.toBeNull();
  });

  it("stop at 20 an hour, even when they arrive together", async () => {
    const { orgId, slug } = await seed({});
    const results = await Promise.allSettled(Array.from({ length: 24 }, (_, i) => requestReport(slug, ask({ email: `p${i}@x.example` }))));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(20);
    expect(results.find((r) => r.status === "rejected")).toMatchObject({ reason: { code: "rate_limited" } });
    expect(await listReportRequests(orgId)).toHaveLength(20);
  });

  it("are refused when the page is off or doesn't take them, without saying which", async () => {
    const slugs = [(await seed({ published: false })).slug, (await seed({ acceptRequests: false })).slug, "no-such-org"];
    for (const slug of slugs) await expect(requestReport(slug, ask())).rejects.toMatchObject({ code: "not_found", message: "This page doesn't take requests." });
  });

  it("needs a real address and a name", () => {
    expect(ReportRequestInput.safeParse({ name: " ", email: "a@b.example", company: "x" }).success).toBe(false);
    expect(ReportRequestInput.safeParse({ name: "a", email: "nope", company: "x" }).success).toBe(false);
  });
});
