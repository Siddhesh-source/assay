import { createFakeProvider, type FakeReply } from "@assay/ai";
import { createMemoryKeyService, emailHash, sealSecret } from "@assay/connectors";
import { agentRuns, closeTenantPool, findings, integrations, newId, orgs, withTenant } from "@assay/db";
import { createBoss, ensureQueues } from "@assay/db/queue";
import { startTestDatabase, type TestDatabase } from "@assay/db/testing";
import { createMemoryStorage } from "@assay/ledger";
import { eq } from "drizzle-orm";
import type { PgBoss } from "pg-boss";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { explainFinding } from "./explain";
import { syncGoogle } from "./google-sync";
import { runTests } from "./test-run";

let testDb: TestDatabase;
let boss: PgBoss;
const storage = createMemoryStorage();
const keys = createMemoryKeyService();
const now = new Date("2026-12-17T08:00:00Z");

beforeAll(async () => {
  testDb = await startTestDatabase();
  process.env.DATABASE_URL = testDb.appUrl;
  boss = createBoss(testDb.appUrl, "worker");
  boss.on("error", (error) => console.error(error));
  await boss.start();
  await ensureQueues(boss);
});
afterAll(async () => {
  await boss?.stop({ graceful: false });
  await closeTenantPool();
  await testDb?.stop();
});

const directory: typeof fetch = async (input) => {
  if (String(input) === "https://oauth2.googleapis.com/token") return Response.json({ access_token: "ya29.fresh" });
  const user = (email: string, extra: object) => ({ primaryEmail: email, creationTime: "2025-01-01T00:00:00Z", lastLoginTime: "2026-12-10T00:00:00Z", isEnrolledIn2Sv: true, ...extra });
  return Response.json({ users: [user("amy@acme.com", { isAdmin: true }), user("bo@acme.com", { isEnrolledIn2Sv: false })] });
};

/** A well-behaved model: quotes the first observed field, as the prompt asks. */
const goodReply: FakeReply = (req) => {
  const observed = JSON.parse(/<observed>(.*)<\/observed>/.exec(req.messages[0]?.content ?? "")?.[1] ?? "{}") as Record<string, unknown>;
  const [field, value] = Object.entries(observed)[0] ?? ["", ""];
  return JSON.stringify({
    headline: "This account can sign in without a second factor",
    why_it_matters: "A stolen password alone is enough to get in.",
    what_we_saw: `${field} is \`${String(value)}\`.`,
    auditor_angle: "An auditor asks for proof every account uses 2-step verification.",
    effort: "minutes",
  });
};

/** Syncs a directory where one person lacks 2SV, runs the tests, and returns the GW-01 finding. */
async function openFinding() {
  const orgId = newId();
  const integrationId = newId();
  await testDb.db.insert(orgs).values({ id: orgId, name: "Org", slug: `org-${orgId.slice(-12)}` });
  const wrappedSecret = await sealSecret(keys, "1//good", { orgId, integrationId });
  await withTenant(orgId, (tx) =>
    tx.insert(integrations).values({ id: integrationId, orgId, kind: "google", externalRef: `C0${orgId.slice(-6)}`, status: "active", config: { customerId: `C0${orgId.slice(-6)}`, departed: [emailHash(orgId, "gone@acme.com")] }, wrappedSecret }),
  );
  const synced = await syncGoogle({ boss, storage, keys, google: { clientId: "c", clientSecret: "s" }, fetch: directory, now: () => now }, { orgId, integrationId });
  if ("skipped" in synced) throw new Error(synced.skipped);
  await runTests({ boss, storage }, { orgId, integrationId, snapshotId: synced.snapshotId });
  const [finding] = await withTenant(orgId, (tx) => tx.select().from(findings).where(eq(findings.testId, "GW-01")));
  if (!finding) throw new Error("GW-01 opened no finding");
  return { orgId, findingId: finding.id, resourceRef: finding.resourceRef };
}

const stored = (orgId: string, findingId: string) =>
  withTenant(orgId, async (tx) => ({ finding: (await tx.select().from(findings).where(eq(findings.id, findingId)))[0], runs: await tx.select().from(agentRuns) }));

describe("agent.explain", () => {
  it("explains a new finding from its evidence and stores it, with one logged run", async () => {
    const job = await openFinding();
    const model = createFakeProvider([goodReply]);
    expect(await explainFinding({ storage, models: () => model, now: () => now }, job)).toEqual({ explained: true });

    const { finding, runs } = await stored(job.orgId, job.findingId);
    expect(finding?.explanation).toMatchObject({ headline: "This account can sign in without a second factor", what_we_saw: "enforcedIn2Sv is `false`.", effort: "minutes" });
    expect(finding?.explainedAt).toEqual(now);
    expect(finding?.status).toBe("open"); // a model never changes a finding's status
    expect(runs.map((r) => [r.agent, r.valid, r.model])).toEqual([["agent.explain", true, "fake-model"]]);
    const prompt = model.requests[0]?.messages[0]?.content ?? "";
    expect(prompt).toContain("<check>GW-01 Every active user has 2-step verification — criteria CC6.1</check>");
    expect(prompt).toContain(`<resource>${job.resourceRef}</resource>`);
    expect(prompt).not.toContain("acme.com"); // only hashes reach the model

    // A retried job doesn't call the model again.
    expect(await explainFinding({ storage, models: () => model }, job)).toEqual({ skipped: "already explained" });
    expect(model.requests).toHaveLength(1);
  });

  it("repairs a bad reply once, and records a finding with no explanation after two", async () => {
    const repaired = await openFinding();
    expect(await explainFinding({ storage, models: () => createFakeProvider(["sure, here you go", goodReply]) }, repaired)).toEqual({ explained: true });
    expect((await stored(repaired.orgId, repaired.findingId)).runs.map((r) => r.valid)).toEqual([false, true]);

    const hopeless = await openFinding();
    const invented = JSON.stringify({ headline: "2FA off", why_it_matters: "x", what_we_saw: 'mfaDevices is "0".', auditor_angle: "x", effort: "minutes" });
    expect(await explainFinding({ storage, models: () => createFakeProvider([invented, invented]) }, hopeless)).toEqual({ skipped: "no valid explanation" });
    const { finding, runs } = await stored(hopeless.orgId, hopeless.findingId);
    expect(finding?.explanation).toBeNull();
    expect(runs.map((r) => r.valid)).toEqual([false, false]);
  });

  it("skips without a model, and for a finding resolved meanwhile", async () => {
    const job = await openFinding();
    expect(await explainFinding({ storage, models: null }, job)).toEqual({ skipped: "no model configured" });
    await withTenant(job.orgId, (tx) => tx.update(findings).set({ status: "resolved" }).where(eq(findings.id, job.findingId)));
    const model = createFakeProvider([goodReply]);
    expect(await explainFinding({ storage, models: () => model }, job)).toEqual({ skipped: "finding resolved" });
    expect(model.requests).toHaveLength(0);
  });

  it("lets a provider failure reach the queue for a retry", async () => {
    const job = await openFinding();
    const down = { name: "fake", model: "m", complete: () => Promise.reject(new Error("The model provider answered 429.")) };
    await expect(explainFinding({ storage, models: () => down }, job)).rejects.toThrow("429");
    expect((await stored(job.orgId, job.findingId)).finding?.explanation).toBeNull();
  });
});
