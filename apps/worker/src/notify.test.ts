import { removeSlackChannel, saveSlackChannel, getSlackChannel, failConnection } from "@assay/alerts";
import { createMemoryKeyService } from "@assay/connectors";
import { auditLog, chainHeads, closeTenantPool, documents, findings, integrations, memberships, newId, orgs, policyAcceptances, reportRequests, slackChannels, testRuns, users, withTenant } from "@assay/db";
import { createBoss, ensureQueues } from "@assay/db/queue";
import { startTestDatabase, type TestDatabase } from "@assay/db/testing";
import type { PgBoss } from "pg-boss";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { notifyDigest, notifyDrift, notifyOther, sweepDigests } from "./notify";

const HOOK = `https://hooks.slack.com/services/${["T00000000", "B00000000", "X".repeat(24)].join("/")}`;
const keys = createMemoryKeyService();
let testDb: TestDatabase;
let boss: PgBoss;
beforeAll(async () => {
  testDb = await startTestDatabase();
  process.env.DATABASE_URL = testDb.appUrl;
  boss = createBoss(testDb.appUrl, "worker");
  await boss.start();
  await ensureQueues(boss);
});
afterAll(async () => {
  await boss?.stop({ graceful: false });
  await closeTenantPool();
  await testDb?.stop();
});

/** Slack, answering with `statuses` in turn (then 200), and what it was sent. */
function slack(...statuses: number[]) {
  const texts: string[] = [];
  const fetcher = vi.fn<typeof fetch>(async (_url, init) => {
    texts.push((JSON.parse(String(init?.body)) as { text: string }).text);
    return new Response("x", { status: statuses.shift() ?? 200 });
  });
  return { texts, deps: { alerts: { keys, fetch: fetcher, appUrl: "https://assay.example" } } };
}

async function seed(options: { channel?: boolean; timezone?: string; now?: Date } = {}) {
  const orgId = newId();
  const slug = `acme-${orgId.slice(-12)}`;
  const people = ["owner", "engineer", "auditor"].map((role) => ({ id: newId(), role: role as "owner" | "engineer" | "auditor" }));
  await testDb.db.insert(orgs).values({ id: orgId, name: "Acme", slug });
  await testDb.db.insert(users).values(people.map((p) => ({ id: p.id, email: `${p.id}@example.com`, name: p.role })));
  await withTenant(orgId, (tx) => tx.insert(memberships).values(people.map((p) => ({ orgId, userId: p.id, role: p.role, accessExpiresAt: p.role === "auditor" ? new Date("2027-05-01") : null }))));
  const actor = { userId: people[0]?.id ?? "", role: "owner" as const };
  const save = (timezone = options.timezone ?? "Asia/Kolkata") => saveSlackChannel({ boss, keys, orgId, actor, input: { webhookUrl: HOOK, label: "#security", timezone }, now: options.now ?? new Date("2026-12-16T00:00:00Z") });
  if (options.channel !== false) await save();
  return { orgId, slug, actor, people, save };
}

async function addFinding(orgId: string, status: "open" | "resolved", resourceRef = newId()) {
  const [integrationId, runId, id] = [newId(), newId(), newId()];
  await withTenant(orgId, async (tx) => {
    await tx.insert(integrations).values({ id: integrationId, orgId, kind: "aws", externalRef: newId(), status: "active" });
    await tx.insert(testRuns).values({ id: runId, orgId, integrationId, testId: "AWS-08", testVersion: 1, status: "fail", startedAt: new Date(), finishedAt: new Date(), summary: {} });
    await tx.insert(findings).values({ id, orgId, testId: "AWS-08", resourceRef, severity: "high", status, firstSeenRun: runId, lastSeenRun: runId });
  });
  return id;
}

describe("the Slack channel", () => {
  it("is sealed, checked with a hello, then active", async () => {
    const { orgId, slug } = await seed();
    const [row] = await withTenant(orgId, (tx) => tx.select().from(slackChannels));
    expect(row?.wrappedWebhook.toString("latin1")).not.toContain("hooks.slack.com");
    const audit = await withTenant(orgId, (tx) => tx.select().from(auditLog));
    expect(JSON.stringify(audit)).toContain("slack.connected");
    expect(JSON.stringify(audit)).not.toContain("hooks.slack.com");
    expect(await getSlackChannel(orgId)).toMatchObject({ status: "pending", lastSentAt: null });
    expect(await boss.findJobs("notify.event", { data: { orgId, kind: "connected" } })).toHaveLength(1);

    const s = slack();
    expect(await notifyOther(s.deps, { orgId, kind: "connected" })).toEqual({ sent: true });
    expect(s.texts).toEqual([expect.stringContaining(`Assay is connected for <https://assay.example/${slug}|Acme>`)]);
    expect(await getSlackChannel(orgId)).toMatchObject({ label: "#security", status: "active", lastError: null, lastSentAt: expect.any(String) as string });
  });

  it("stops at a dead webhook until a person saves a new one, and retries a busy Slack", async () => {
    const { orgId, save } = await seed();
    const s = slack(503, 404);
    await expect(notifyOther(s.deps, { orgId, kind: "connected" })).rejects.toThrow("Slack answered 503.");
    expect((await getSlackChannel(orgId))?.status).toBe("pending");
    expect(await notifyOther(s.deps, { orgId, kind: "connected" })).toMatchObject({ sent: false });
    expect(await getSlackChannel(orgId)).toMatchObject({ status: "error", lastError: expect.stringContaining("no longer accepts") as string });
    expect(await notifyOther(s.deps, { orgId, kind: "connected" })).toEqual({ sent: false, reason: "the channel needs reconnecting" });
    expect(s.texts).toHaveLength(2);
    await save();
    expect(await notifyOther(s.deps, { orgId, kind: "connected" })).toEqual({ sent: true });
    await failConnection(orgId); // too late: it already worked
    expect((await getSlackChannel(orgId))?.status).toBe("active");
  });

  it("says when the hello never got through, and can be removed", async () => {
    const { orgId, actor } = await seed();
    await failConnection(orgId);
    expect(await getSlackChannel(orgId)).toMatchObject({ status: "error", lastError: expect.stringContaining("didn't get through") as string });
    await expect(removeSlackChannel({ orgId, actor: { ...actor, role: "engineer" } })).rejects.toMatchObject({ code: "forbidden" });
    expect(await removeSlackChannel({ orgId, actor })).toEqual({ removed: true });
    expect(await removeSlackChannel({ orgId, actor })).toEqual({ removed: false });
    expect(await getSlackChannel(orgId)).toBeNull();
  });
});

describe("alerts", () => {
  it("posts drift with links, and nothing without a channel or about another org", async () => {
    const { orgId, slug } = await seed();
    const other = await seed({ channel: false });
    const open = await addFinding(orgId, "open", "db-1");
    const foreign = await addFinding(other.orgId, "open", "db-secret");
    const s = slack();
    expect(await notifyDrift(s.deps, { orgId, findingIds: [open, foreign] })).toEqual({ sent: true });
    expect(s.texts[0]).toContain(`<https://assay.example/${slug}/findings?f=${open}|AWS-08`);
    expect(s.texts[0]).not.toContain("db-secret");
    expect(s.texts[0]).toContain("RDS backups are off or kept for less than 7 days");
    await notifyDrift(s.deps, { orgId, findingIds: [await addFinding(orgId, "resolved")] });
    expect(s.texts.pop()).toContain("RDS automated backups on, retention at least 7 days");
    expect(await notifyDrift(s.deps, { orgId: other.orgId, findingIds: [foreign] })).toEqual({ sent: false, reason: "no Slack channel" });
    expect(s.texts).toHaveLength(1);
  });

  it("posts the published chain head and a report request, without the buyer's address", async () => {
    const { orgId } = await seed();
    const ref = newId();
    await withTenant(orgId, async (tx) => {
      await tx.insert(chainHeads).values({ id: newId(), orgId, date: "2026-12-22", seq: 7n, hash: Buffer.alloc(32, 1) });
      await tx.insert(reportRequests).values({ id: ref, orgId, name: "Dana", company: "Globex", email: "dana@globex.example" });
    });
    const s = slack();
    await notifyOther(s.deps, { orgId, kind: "chain-head", ref: "2026-12-22" });
    await notifyOther(s.deps, { orgId, kind: "report-request", ref });
    expect(s.texts[0]).toBe(`Evidence chain head for 2026-12-22: record 7, \`${"01".repeat(32)}\``);
    expect(s.texts[1]).toContain("*Dana* from *Globex*");
    expect(s.texts[1]).not.toContain("dana@");
  });
});

describe("weekly digest", () => {
  const digests = (orgId: string) => boss.findJobs("notify.digest", { data: { orgId } });

  it("goes out once, when that org's own Monday reaches 09:00", async () => {
    const india = await seed({ timezone: "Asia/Kolkata" });
    const york = await seed({ timezone: "America/New_York" });
    const open = await addFinding(india.orgId, "open");
    await addFinding(india.orgId, "resolved");
    await sweepDigests(boss, new Date("2026-12-21T03:15:00Z")); // 08:45 in India
    expect(await digests(india.orgId)).toHaveLength(0);
    await sweepDigests(boss, new Date("2026-12-21T03:30:00Z"));
    await sweepDigests(boss, new Date("2026-12-21T03:45:00Z"));
    expect((await digests(india.orgId)).map((j) => j.data)).toEqual([{ orgId: india.orgId, findingIds: [open] }]);
    expect(await digests(york.orgId)).toHaveLength(0);
    await sweepDigests(boss, new Date("2026-12-21T16:00:00Z")); // worker was down at 09:00 in New York
    expect(await digests(york.orgId)).toHaveLength(1);
    await sweepDigests(boss, new Date("2026-12-28T03:30:00Z"));
    expect(await digests(india.orgId)).toHaveLength(2);
  });

  it("waits a week when the channel was connected after 09:00 on a Monday", async () => {
    const { orgId } = await seed({ now: new Date("2026-12-21T06:00:00Z") });
    await sweepDigests(boss, new Date("2026-12-21T06:15:00Z"));
    expect(await digests(orgId)).toHaveLength(0);
  });

  it("counts people who haven't accepted every current policy; auditors and old versions don't count", async () => {
    const { orgId, people } = await seed();
    const v = (key: string, version: number) => ({ id: newId(), orgId, kind: "policy" as const, policyKey: key, title: key, version, body: "", status: "approved" as const });
    const [old, access, backup] = [v("access-control", 1), v("access-control", 2), v("backup", 1)];
    await withTenant(orgId, (tx) => tx.insert(documents).values([old, access, backup]));
    const accept = (userId: string, ...ids: string[]) => withTenant(orgId, (tx) => tx.insert(policyAcceptances).values(ids.map((documentId) => ({ id: newId(), orgId, documentId, userId }))));
    const [owner, engineer] = people.map((p) => p.id) as [string, string];
    await accept(owner, access.id, backup.id);
    await accept(engineer, old.id, backup.id);
    const s = slack();
    await notifyDigest(s.deps, { orgId, findingIds: [] });
    expect(s.texts[0]).toContain("No open findings.\n1 person hasn't accepted");
    await accept(engineer, access.id);
    await notifyDigest(s.deps, { orgId, findingIds: [] });
    expect(s.texts[1]).not.toContain("accepted");
  });
});
