import { auditLog, closeTenantPool, findings, integrations, newId, orgs, remediations, testRuns, users, withTenant } from "@assay/db";
import { createBoss, ensureQueues } from "@assay/db/queue";
import { startTestDatabase, type TestDatabase } from "@assay/db/testing";
import { eq } from "drizzle-orm";
import type { PgBoss } from "pg-boss";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { requestFix } from "./request";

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

async function seed(status: "open" | "resolved" | "accepted_risk" = "open") {
  const orgId = newId();
  const userId = newId();
  const integrationId = newId();
  const runId = newId();
  const findingId = newId();
  await testDb.db.insert(orgs).values({ id: orgId, name: "Org", slug: `org-${orgId.slice(-12)}` });
  await testDb.db.insert(users).values({ id: userId, email: `eng-${userId}@example.com`, name: "Eng" });
  await withTenant(orgId, async (tx) => {
    await tx.insert(integrations).values({ id: integrationId, orgId, kind: "aws", externalRef: newId(), status: "active" });
    await tx.insert(testRuns).values({ id: runId, orgId, integrationId, testId: "AWS-01", testVersion: 1, status: "fail", startedAt: new Date(), finishedAt: new Date(), summary: {} });
    await tx.insert(findings).values({ id: findingId, orgId, testId: "AWS-01", resourceRef: "arn:aws:iam::1:root", severity: "critical", status, firstSeenRun: runId, lastSeenRun: runId });
  });
  return { orgId, userId, findingId };
}

const queued = async (findingId: string) => (await boss.findJobs("agent.remediate", { data: { findingId } })).length;

describe("requestFix", () => {
  it("records a requested fix, audits it and queues agent.remediate once", async () => {
    const { orgId, userId, findingId } = await seed();
    const first = await requestFix({ boss, orgId, findingId, actor: { userId, role: "engineer" } });
    expect(first).toMatchObject({ findingId, status: "requested", created: true });

    const again = await requestFix({ boss, orgId, findingId, actor: { userId, role: "admin" } });
    expect(again).toEqual({ ...first, created: false });

    const rows = await withTenant(orgId, async (tx) => ({
      fixes: await tx.select().from(remediations),
      audit: await tx.select().from(auditLog).where(eq(auditLog.action, "remediation.requested")),
    }));
    expect(rows.fixes).toMatchObject([{ id: first.id, status: "requested", requestedBy: userId, findingId }]);
    expect(rows.audit).toMatchObject([{ actorUserId: userId, targetType: "finding", targetId: findingId, details: { remediationId: first.id } }]);
    expect(await queued(findingId)).toBe(1);
  });

  it("returns a drafted fix instead of asking again", async () => {
    const { orgId, userId, findingId } = await seed();
    const id = newId();
    await withTenant(orgId, (tx) => tx.insert(remediations).values({ id, orgId, findingId, status: "proposed" }));
    expect(await requestFix({ boss, orgId, findingId, actor: { userId, role: "owner" } })).toEqual({ id, findingId, status: "proposed", created: false });
    expect(await queued(findingId)).toBe(0);
  });

  it("refuses auditors, closed findings and other orgs' findings", async () => {
    const open = await seed();
    await expect(requestFix({ boss, ...open, actor: { userId: open.userId, role: "auditor" } })).rejects.toMatchObject({ code: "forbidden" });
    const resolved = await seed("resolved");
    await expect(requestFix({ boss, ...resolved, actor: { userId: resolved.userId, role: "owner" } })).rejects.toMatchObject({ code: "finding_closed", message: "This finding is already resolved." });
    const accepted = await seed("accepted_risk");
    await expect(requestFix({ boss, ...accepted, actor: { userId: accepted.userId, role: "owner" } })).rejects.toMatchObject({ code: "finding_closed" });
    const other = await seed();
    await expect(requestFix({ boss, orgId: other.orgId, findingId: open.findingId, actor: { userId: other.userId, role: "owner" } })).rejects.toMatchObject({ code: "not_found" });
    expect(await queued(open.findingId)).toBe(0);
  });
});
