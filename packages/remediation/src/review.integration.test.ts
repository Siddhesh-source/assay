import { auditLog, closeTenantPool, findings, integrations, newId, orgs, remediations, testRuns, users, withTenant, type RemediationStatus } from "@assay/db";
import { createBoss, ensureQueues } from "@assay/db/queue";
import { startTestDatabase, type TestDatabase } from "@assay/db/testing";
import type { PgBoss } from "pg-boss";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { requestFix } from "./request";
import { approveFix, discardFix, recordMerge } from "./review";

let testDb: TestDatabase;
let boss: PgBoss;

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

async function seed(status: RemediationStatus = "proposed") {
  const orgId = newId();
  const userId = newId();
  const awsId = newId();
  const runId = newId();
  const findingId = newId();
  const fixId = newId();
  await testDb.db.insert(orgs).values({ id: orgId, name: "Org", slug: `org-${orgId.slice(-12)}` });
  await testDb.db.insert(users).values({ id: userId, email: `eng-${userId}@example.com`, name: "Eng" });
  await withTenant(orgId, async (tx) => {
    await tx.insert(integrations).values({ id: awsId, orgId, kind: "aws", externalRef: newId(), status: "active" });
    await tx.insert(testRuns).values({ id: runId, orgId, integrationId: awsId, testId: "AWS-05", testVersion: 1, status: "fail", startedAt: new Date(), finishedAt: new Date(), summary: {} });
    await tx.insert(findings).values({ id: findingId, orgId, testId: "AWS-05", resourceRef: "arn:aws:s3:::logs", severity: "critical", status: "fix_proposed", firstSeenRun: runId, lastSeenRun: runId });
    await tx.insert(remediations).values({ id: fixId, orgId, findingId, status, repository: "acme/infra", baseSha: "base1", branch: status === "approved" ? "assay/fix-aws-05-12345678" : null });
  });
  return { orgId, userId, awsId, findingId, fixId };
}

const state = (orgId: string) =>
  withTenant(orgId, async (tx) => ({ fix: (await tx.select().from(remediations))[0], finding: (await tx.select().from(findings))[0], audit: await tx.select().from(auditLog) }));
const queued = async (remediationId: string) => (await boss.findJobs("remediation.open-pr", { data: { remediationId } })).length;

describe("approveFix", () => {
  it("approves a proposed fix once, audits it and queues the pull request", async () => {
    const s = await seed();
    const actor = { userId: s.userId, role: "engineer" as const };
    expect(await approveFix({ boss, orgId: s.orgId, remediationId: s.fixId, actor })).toEqual({ id: s.fixId, status: "approved", prUrl: null });
    expect(await approveFix({ boss, orgId: s.orgId, remediationId: s.fixId, actor })).toEqual({ id: s.fixId, status: "approved", prUrl: null });
    const { fix, audit } = await state(s.orgId);
    expect(fix).toMatchObject({ status: "approved", approvedBy: s.userId });
    expect(audit).toMatchObject([{ action: "remediation.approved", actorUserId: s.userId, targetId: s.fixId, details: { repository: "acme/infra", baseSha: "base1" } }]);
    expect(await queued(s.fixId)).toBe(1);
    // A fix whose PR is in flight is the open one: asking again doesn't draft a second.
    expect(await requestFix({ boss, orgId: s.orgId, findingId: s.findingId, actor })).toMatchObject({ id: s.fixId, status: "approved", created: false });
  });

  it("refuses auditors, fixes not waiting for a decision, and other orgs' fixes", async () => {
    const s = await seed();
    await expect(approveFix({ boss, orgId: s.orgId, remediationId: s.fixId, actor: { userId: s.userId, role: "auditor" } })).rejects.toMatchObject({ code: "forbidden" });
    const human = await seed("needs_human");
    await expect(approveFix({ boss, orgId: human.orgId, remediationId: human.fixId, actor: { userId: human.userId, role: "owner" } })).rejects.toMatchObject({ code: "fix_not_open" });
    await expect(approveFix({ boss, orgId: human.orgId, remediationId: s.fixId, actor: { userId: human.userId, role: "owner" } })).rejects.toMatchObject({ code: "not_found" });
    expect(await queued(s.fixId)).toBe(0);
  });
});

describe("discardFix", () => {
  it("discards a proposed fix and reopens the finding; an approved one stays", async () => {
    const s = await seed();
    expect(await discardFix({ orgId: s.orgId, remediationId: s.fixId, actor: { userId: s.userId, role: "admin" } })).toMatchObject({ status: "rejected" });
    const { fix, finding, audit } = await state(s.orgId);
    expect(fix?.status).toBe("rejected");
    expect(finding?.status).toBe("open");
    expect(audit).toMatchObject([{ action: "remediation.discarded", details: { was: "proposed" } }]);
    await expect(approveFix({ boss, orgId: s.orgId, remediationId: s.fixId, actor: { userId: s.userId, role: "admin" } })).rejects.toMatchObject({ code: "fix_not_open" });

    const approved = await seed("approved");
    await expect(discardFix({ orgId: approved.orgId, remediationId: approved.fixId, actor: { userId: approved.userId, role: "owner" } })).rejects.toMatchObject({ code: "fix_not_open" });
  });
});

describe("recordMerge", () => {
  it("marks the approved fix on that branch merged once and names the integration to re-sync", async () => {
    const s = await seed("approved");
    const pr = { repository: "acme/infra", branch: "assay/fix-aws-05-12345678", url: "https://github.com/acme/infra/pull/9" };
    expect(await recordMerge(s.orgId, pr)).toEqual([{ integrationId: s.awsId, kind: "aws" }]);
    expect(await recordMerge(s.orgId, pr)).toEqual([]);
    expect(await recordMerge(s.orgId, { ...pr, branch: "assay/fix-aws-05-other" })).toEqual([]);
    const { fix, audit } = await state(s.orgId);
    expect(fix?.status).toBe("merged");
    expect(audit).toMatchObject([{ action: "remediation.merged", actorUserId: null, details: { url: pr.url } }]);
  });
});
