import { closeTenantPool, documents, findings, integrations, newId, orgs, remediations, testRuns, withTenant } from "@assay/db";
import { startTestDatabase, type TestDatabase } from "@assay/db/testing";
import { appendEvidence, createMemoryStorage } from "@assay/ledger";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getFinding, listFindings } from "./findings";
import { evidenceStreak, getReadiness } from "./readiness";
import { getScanProgress } from "./scan";
import { getWaiting } from "./waiting";

let testDb: TestDatabase;
const storage = createMemoryStorage();
const now = new Date("2026-12-17T12:00:00Z");
const daysAgo = (n: number, hour = 9) => new Date(Date.UTC(2026, 11, 17 - n, hour));

beforeAll(async () => {
  testDb = await startTestDatabase();
  process.env.DATABASE_URL = testDb.appUrl;
});
afterAll(async () => {
  await closeTenantPool();
  await testDb?.stop();
});

async function org() {
  const id = newId();
  await testDb.db.insert(orgs).values({ id, name: "Org", slug: `org-${id.slice(-12)}` });
  return id;
}

async function integration(orgId: string, kind: "aws" | "github", status: "active" | "revoked" = "active") {
  const id = newId();
  await withTenant(orgId, (tx) => tx.insert(integrations).values({ id, orgId, kind, externalRef: newId(), status }));
  return id;
}

/** A run plus its evidence record, as test.run writes them. */
async function run(orgId: string, integrationId: string, testId: string, status: "pass" | "fail" | "not_applicable", at: Date, results: { resourceRef: string; observed: Record<string, unknown> }[] = []) {
  const id = newId();
  await withTenant(orgId, async (tx) => {
    await tx.insert(testRuns).values({ id, orgId, integrationId, testId, testVersion: 1, status, startedAt: at, finishedAt: at, summary: {} });
    await appendEvidence(tx, { orgId, testRunId: id, recordedAt: at, payload: { test: testId, status, results: results.map((r) => ({ ...r, status, reason: "x" })) } }, storage);
  });
  return id;
}

async function finding(orgId: string, runId: string, values: Partial<typeof findings.$inferInsert> & { testId: string; severity: "critical" | "high" | "medium" | "low" }) {
  const id = newId();
  await withTenant(orgId, (tx) => tx.insert(findings).values({ id, orgId, resourceRef: newId(), firstSeenRun: runId, lastSeenRun: runId, ...values }));
  return id;
}

describe("getReadiness", () => {
  it("counts each test's latest run, skips revoked integrations and not-applicable tests, and trends 14 days", async () => {
    const orgId = await org();
    const aws = await integration(orgId, "aws");
    const gone = await integration(orgId, "github", "revoked");
    await run(orgId, aws, "AWS-01", "pass", daysAgo(2));
    await run(orgId, aws, "AWS-01", "fail", daysAgo(0));
    await run(orgId, aws, "AWS-02", "pass", daysAgo(2));
    await run(orgId, aws, "AWS-07", "not_applicable", daysAgo(0));
    await run(orgId, gone, "GH-02", "fail", daysAgo(0));

    const r = await getReadiness(orgId, now);
    expect(r.integrations).toBe(1);
    expect(r.controls).toEqual({ passing: 1, total: 2 });
    expect(r.lastRunAt).toBe(daysAgo(0).toISOString());
    const [cc6, cc7, cc8] = r.families;
    expect(cc6).toMatchObject({ id: "CC6", name: "Access", passing: 1, total: 2 });
    expect(cc7).toMatchObject({ id: "CC7", passing: 0, total: 0 });
    expect(r.trend.slice(-4)).toEqual([
      { day: "2026-12-14", passing: 0, total: 0 },
      { day: "2026-12-15", passing: 2, total: 2 },
      { day: "2026-12-16", passing: 2, total: 2 },
      { day: "2026-12-17", passing: 1, total: 2 },
    ]);
    // What needs work comes first; not-applicable checks and revoked systems don't appear.
    expect(r.checks.map((c) => [c.id, c.status])).toEqual([["AWS-01", "fail"], ["AWS-02", "pass"]]);
    expect(cc8).toMatchObject({ id: "CC8", total: 0 }); // GH-02 is CC8.1, but its integration was revoked
    expect(r.evidenceDays).toBe(1); // evidence today, none yesterday
  });

  it("counts urgent open findings and pins the most severe, open longest", async () => {
    const orgId = await org();
    const aws = await integration(orgId, "aws");
    const runId = await run(orgId, aws, "AWS-01", "fail", daysAgo(0));
    await finding(orgId, runId, { testId: "AWS-03", severity: "high", createdAt: daysAgo(5) });
    const oldCritical = await finding(orgId, runId, { testId: "AWS-01", severity: "critical", createdAt: daysAgo(3) });
    await finding(orgId, runId, { testId: "AWS-01", severity: "critical", createdAt: daysAgo(1) });
    await finding(orgId, runId, { testId: "AWS-04", severity: "critical", status: "resolved", createdAt: daysAgo(9) });
    await finding(orgId, runId, { testId: "AWS-06", severity: "low" });

    const r = await getReadiness(orgId, now);
    expect(r.urgentOpen).toBe(3);
    expect(r.openFindings).toBe(4);
    expect(r.pinned).toMatchObject({ id: oldCritical, severity: "critical", headline: "Root account has no MFA or still has access keys", explained: false });
  });

  it("pins a finding with a fix ready ahead of an older one just as severe", async () => {
    const orgId = await org();
    const runId = await run(orgId, await integration(orgId, "aws"), "AWS-01", "fail", daysAgo(0));
    await finding(orgId, runId, { testId: "AWS-03", severity: "high", createdAt: daysAgo(5) });
    const ready = await finding(orgId, runId, { testId: "AWS-05", severity: "high", status: "fix_proposed", createdAt: daysAgo(1) });
    expect((await getReadiness(orgId, now)).pinned?.id).toBe(ready);
    const critical = await finding(orgId, runId, { testId: "AWS-01", severity: "critical", createdAt: daysAgo(0) });
    expect((await getReadiness(orgId, now)).pinned?.id).toBe(critical);
  });

  it("is empty for a new org and never sees another org's data", async () => {
    const orgId = await org();
    expect(await getReadiness(orgId, now)).toEqual({
      integrations: 0,
      lastRunAt: null,
      controls: { passing: 0, total: 0 },
      urgentOpen: 0,
      openFindings: 0,
      evidenceDays: 0,
      families: [
        { id: "CC6", name: "Access", passing: 0, total: 0 },
        { id: "CC7", name: "Monitoring", passing: 0, total: 0 },
        { id: "CC8", name: "Change management", passing: 0, total: 0 },
      ],
      checks: [],
      trend: expect.arrayContaining([{ day: "2026-12-17", passing: 0, total: 0 }]) as unknown,
      pinned: null,
    });
  });
});

describe("getWaiting", () => {
  it("counts findings and policies that need a person, by the policy's latest version, for one org only", async () => {
    const orgId = await org();
    const runId = await run(orgId, await integration(orgId, "aws"), "AWS-01", "fail", daysAgo(0));
    await finding(orgId, runId, { testId: "AWS-01", severity: "high" });
    await finding(orgId, runId, { testId: "AWS-05", severity: "low", status: "fix_proposed" });
    await finding(orgId, runId, { testId: "AWS-06", severity: "low", status: "resolved" });
    const policy = (policyKey: string, version: number, status: "draft" | "approved") => ({ id: newId(), orgId, kind: "policy" as const, policyKey, title: policyKey, version, status, body: "x" });
    await withTenant(orgId, (tx) => tx.insert(documents).values([policy("access-control", 1, "approved"), policy("access-control", 2, "draft"), policy("incident-response", 1, "approved")]));
    expect(await getWaiting(orgId)).toEqual({ findings: 2, policies: 1, answers: 0 });
    expect(await getWaiting(await org())).toEqual({ findings: 0, policies: 0, answers: 0 });
  });
});

describe("evidenceStreak", () => {
  it("counts consecutive days back from today, or from yesterday before today's first record", () => {
    expect(evidenceStreak(["2026-12-17", "2026-12-16", "2026-12-15", "2026-12-13"], now)).toBe(3);
    expect(evidenceStreak(["2026-12-16", "2026-12-15"], now)).toBe(2);
    expect(evidenceStreak(["2026-12-14"], now)).toBe(0);
  });
});

describe("listFindings", () => {
  it("lists active findings most severe first, filters, and pages without gaps or repeats", async () => {
    const orgId = await org();
    const aws = await integration(orgId, "aws");
    const runId = await run(orgId, aws, "AWS-01", "fail", daysAgo(0));
    const ids = {
      low: await finding(orgId, runId, { testId: "AWS-06", severity: "low" }),
      crit1: await finding(orgId, runId, { testId: "AWS-01", severity: "critical" }),
      high: await finding(orgId, runId, { testId: "AWS-03", severity: "high" }),
      crit2: await finding(orgId, runId, { testId: "AWS-01", severity: "critical", status: "fix_proposed" }),
      done: await finding(orgId, runId, { testId: "AWS-02", severity: "high", status: "resolved" }),
    };

    const all = await listFindings(orgId);
    expect(all.findings.map((f) => f.id)).toEqual([ids.crit2, ids.crit1, ids.high, ids.low]);
    expect(all.nextCursor).toBeNull();

    const paged: string[] = [];
    let cursor: string | undefined;
    do {
      const page = await listFindings(orgId, { limit: 1, cursor });
      paged.push(...page.findings.map((f) => f.id));
      cursor = page.nextCursor ?? undefined;
    } while (cursor);
    expect(paged).toEqual(all.findings.map((f) => f.id));

    expect((await listFindings(orgId, { severity: ["high"], status: "all" })).findings.map((f) => f.id).sort()).toEqual([ids.high, ids.done].sort());
    expect((await listFindings(orgId, { status: "resolved" })).findings.map((f) => f.id)).toEqual([ids.done]);
    expect((await listFindings(orgId, { test: "AWS-06" })).findings.map((f) => f.id)).toEqual([ids.low]);
    expect((await listFindings(await org())).findings).toEqual([]);
    expect((await listFindings(orgId, { cursor: "not-a-cursor" })).findings).toHaveLength(4);
  });
});

describe("getFinding", () => {
  it("returns the explanation, observed values from evidence, evidence hashes and history", async () => {
    const orgId = await org();
    const aws = await integration(orgId, "aws");
    const resourceRef = "arn:aws:iam::123456789012:root";
    const first = await run(orgId, aws, "AWS-01", "fail", daysAgo(3), [{ resourceRef, observed: { mfaActive: false, activeAccessKeys: 2 } }]);
    const latest = await run(orgId, aws, "AWS-01", "fail", daysAgo(0), [{ resourceRef, observed: { mfaActive: false, activeAccessKeys: 1 } }]);
    const explanation = { headline: "Root can sign in without MFA", why_it_matters: "x", what_we_saw: "mfaActive is false", auditor_angle: "CC6.1", effort: "minutes" };
    const id = await finding(orgId, first, { testId: "AWS-01", severity: "critical", resourceRef, lastSeenRun: latest, explanation, explainedAt: daysAgo(3) });

    const d = await getFinding(orgId, id, storage);
    expect(d).toMatchObject({
      headline: "Root can sign in without MFA",
      title: "Root account has MFA and no access keys",
      criteria: ["CC6.1"],
      explained: true,
      fixable: false,
      fix: null,
      explanation,
      observed: { status: "ok", values: { mfaActive: false, activeAccessKeys: 1 } },
    });
    expect(d?.evidence.map((e) => e.run)).toEqual(["latest", "first"]);
    expect(d?.evidence.every((e) => /^[0-9a-f]{64}$/.test(e.hash))).toBe(true);
    expect(d?.history.map((h) => h.id)).toEqual([latest, first]);

    const fixId = newId();
    await withTenant(orgId, (tx) => tx.insert(remediations).values({ id: fixId, orgId, findingId: id, status: "requested" }));
    expect((await getFinding(orgId, id, storage))?.fix).toMatchObject({ id: fixId, status: "requested", files: [], checks: [], prTitle: null });

    // A drafted fix comes with its split diff and checks; a later discarded one is skipped.
    const before = 'resource "aws_s3_bucket" "b" {\n  bucket = "logs"\n}';
    const after = `${before}\n\nresource "aws_s3_bucket_versioning" "b" {\n  bucket = aws_s3_bucket.b.id\n}`;
    await withTenant(orgId, async (tx) => {
      await tx
        .update(remediations)
        .set({
          status: "proposed",
          risk: "low",
          repository: "acme/infra",
          baseBranch: "main",
          prTitle: "fix(security): version the logs bucket",
          prBody: "## What",
          changes: [{ path: "infra/s3.tf", before, after, created: false, blobSha: "b1" }],
          checks: [{ name: "fmt", status: "pass", detail: "Formatted." }],
        })
        .where(eq(remediations.id, fixId));
      await tx.insert(remediations).values({ id: newId(), orgId, findingId: id, status: "rejected", createdAt: new Date(Date.now() + 60_000) });
    });
    const fix = (await getFinding(orgId, id, storage))?.fix;
    expect(fix).toMatchObject({ id: fixId, status: "proposed", risk: "low", repository: "acme/infra", prTitle: "fix(security): version the logs bucket", checks: [{ name: "fmt", status: "pass" }] });
    expect(fix?.files).toMatchObject([{ path: "infra/s3.tf", created: false, added: 4, removed: 0 }]);
    expect(fix?.files[0]?.rows.at(-1)).toEqual({ kind: "row", left: null, right: { no: 7, text: "}", kind: "add" } });

    expect((await getFinding(orgId, id, null))?.observed).toEqual({ status: "unavailable", reason: "The evidence store isn't configured on this server." });
    expect(await getFinding(await org(), id, storage)).toBeNull();
  });
});

describe("getScanProgress", () => {
  it("lists every check by connector, and words a failure as what is wrong", async () => {
    const orgId = await org();
    const before = await getScanProgress(orgId);
    expect(before.map((c) => [c.kind, c.ran, c.lines.length])).toEqual([["aws", 0, 8], ["github", 0, 6], ["google", 0, 4]]);
    const github = await integration(orgId, "github");
    await run(orgId, github, "GH-06", "fail", daysAgo(0));
    await run(orgId, github, "GH-03", "pass", daysAgo(0));
    await run(orgId, github, "GH-04", "not_applicable", daysAgo(0));
    const scan = (await getScanProgress(orgId))[1];
    expect(scan).toMatchObject({ kind: "github", ran: 3, passing: 1, failing: 1 });
    expect(scan?.lines.find((l) => l.id === "GH-06")).toEqual({ id: "GH-06", status: "fail", text: "Secret scanning is off" });
    expect(scan?.lines.find((l) => l.id === "GH-03")?.text).toBe("Force pushes to default branch blocked");
  });
});
