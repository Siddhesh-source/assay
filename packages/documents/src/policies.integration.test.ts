import { auditLog, closeTenantPool, documents, newId, orgProfiles, orgs, users, withTenant } from "@assay/db";
import { createBoss, ensureQueues } from "@assay/db/queue";
import { startTestDatabase, type TestDatabase } from "@assay/db/testing";
import { eq } from "drizzle-orm";
import type { PgBoss } from "pg-boss";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { approvePolicy, requestPolicyDraft, savePolicyVersion, updateProfile } from "./policies";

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

async function seed() {
  const orgId = newId();
  const userId = newId();
  await testDb.db.insert(orgs).values({ id: orgId, name: "Acme", slug: `acme-${orgId.slice(-12)}` });
  await testDb.db.insert(users).values({ id: userId, email: `${userId}@example.com`, name: "Priya" });
  return { orgId, owner: { userId, role: "owner" as const } };
}

const citations = [
  { id: "E1", summary: "Company profile entered by the owner: 18 people; stack: AWS.", source: { kind: "profile" } },
  { id: "E2", summary: 'AWS-08 "RDS automated backups on" passed on 2 of 2 resources.', source: { kind: "test", testId: "AWS-08", status: "pass", evidenceId: null, seq: "4" } },
];
const sections = (backups: string) => [
  { heading: "Purpose and scope", body_md: "This covers production data [E1]." },
  { heading: "Backups", body_md: backups },
];

/** What the worker leaves behind: the agent's draft on the drafting version. */
const agentDrafts = (orgId: string, id: string, backups: string) =>
  withTenant(orgId, (tx) => tx.update(documents).set({ status: "draft", sections: sections(backups), citations }).where(eq(documents.id, id)));

const audit = (orgId: string) => withTenant(orgId, (tx) => tx.select({ action: auditLog.action }).from(auditLog)).then((rows) => rows.map((r) => r.action));

describe("policy documents", () => {
  it("draft, edit, approve: versions, guards, audit trail and one job per request", async () => {
    const { orgId, owner } = await seed();
    const first = await requestPolicyDraft({ boss, orgId, policyKey: "business-continuity", actor: owner });
    expect(first).toMatchObject({ version: 1, status: "drafting", created: true });
    // Asking again while it drafts gives the same version and no second job.
    expect(await requestPolicyDraft({ boss, orgId, policyKey: "business-continuity", actor: owner })).toMatchObject({ id: first.id, created: false });
    expect(await boss.findJobs("agent.policy", { data: { orgId } })).toHaveLength(1);
    await expect(savePolicyVersion({ orgId, policyKey: "business-continuity", actor: owner, input: { basedOn: 1, sections: sections("x") } })).rejects.toMatchObject({ code: "version_conflict" });

    await agentDrafts(orgId, first.id, "We back up daily [E2]. Restores are tested [OWNER TO CONFIRM: how often?].");
    await expect(approvePolicy({ orgId, policyKey: "business-continuity", version: 1, actor: owner })).rejects.toMatchObject({ code: "policy_not_ready", message: "Answer the open question in the text before approving." });

    // The owner answers the question; the edit is a new version with the same evidence.
    await expect(savePolicyVersion({ orgId, policyKey: "business-continuity", actor: owner, input: { basedOn: 1, sections: sections("We back up daily [E7].") } })).rejects.toMatchObject({ code: "invalid_input" });
    const edited = await savePolicyVersion({ orgId, policyKey: "business-continuity", actor: owner, input: { basedOn: 1, sections: sections("We back up daily [E2]. Restores are tested every quarter.") } });
    expect(edited).toMatchObject({ version: 2, status: "draft" });
    await expect(savePolicyVersion({ orgId, policyKey: "business-continuity", actor: owner, input: { basedOn: 1, sections: sections("late") } })).rejects.toMatchObject({ code: "version_conflict" });
    await expect(approvePolicy({ orgId, policyKey: "business-continuity", version: 1, actor: owner })).rejects.toMatchObject({ code: "version_conflict" });

    expect(await approvePolicy({ orgId, policyKey: "business-continuity", version: 2, actor: owner })).toMatchObject({ version: 2, status: "approved", created: true });
    expect(await approvePolicy({ orgId, policyKey: "business-continuity", version: 2, actor: owner })).toMatchObject({ created: false });
    const rows = await withTenant(orgId, (tx) => tx.select().from(documents).where(eq(documents.policyKey, "business-continuity")));
    const v2 = rows.find((r) => r.version === 2);
    expect(v2).toMatchObject({ status: "approved", author: "human", approvedBy: owner.userId, citations, openQuestions: [] });
    expect(v2?.body).toContain("## Backups\n\nWe back up daily [E2].");
    expect(await audit(orgId)).toEqual(expect.arrayContaining(["policy.draft_requested", "policy.edited", "policy.approved"]));
  });

  it("an edit after a failed draft starts from no evidence; unknown keys and roles are refused", async () => {
    const { orgId, owner } = await seed();
    const failed = await requestPolicyDraft({ boss, orgId, policyKey: "vendor-management", actor: owner });
    await withTenant(orgId, (tx) => tx.update(documents).set({ status: "failed", error: "no model" }).where(eq(documents.id, failed.id)));
    await expect(savePolicyVersion({ orgId, policyKey: "vendor-management", actor: owner, input: { basedOn: 1, sections: sections("We review vendors [E1].") } })).rejects.toMatchObject({ code: "invalid_input" });
    const uncited = [{ heading: "Vendor review", body_md: "We review vendors [OWNER TO CONFIRM: how often?]." }];
    expect(await savePolicyVersion({ orgId, policyKey: "vendor-management", actor: owner, input: { basedOn: 1, sections: uncited } })).toMatchObject({ version: 2 });

    await expect(requestPolicyDraft({ boss, orgId, policyKey: "made-up", actor: owner })).rejects.toMatchObject({ code: "not_found" });
    const engineer = { userId: owner.userId, role: "engineer" as const };
    await expect(requestPolicyDraft({ boss, orgId, policyKey: "encryption", actor: engineer })).rejects.toMatchObject({ code: "forbidden" });
    await expect(approvePolicy({ orgId, policyKey: "vendor-management", version: 2, actor: { ...owner, role: "auditor" } })).rejects.toMatchObject({ code: "forbidden" });
  });

  it("upserts the profile and dedupes the stack", async () => {
    const { orgId, owner } = await seed();
    await updateProfile({ orgId, actor: owner, profile: { headcount: 12, stack: ["AWS", "aws", "GitHub"] } });
    await updateProfile({ orgId, actor: owner, profile: { headcount: 14, stack: ["AWS", "GitHub", "Linear"] } });
    const [row] = await withTenant(orgId, (tx) => tx.select().from(orgProfiles));
    expect(row).toMatchObject({ headcount: 14, stack: ["AWS", "GitHub", "Linear"], updatedBy: owner.userId });
    await updateProfile({ orgId, actor: owner, profile: { headcount: null, stack: ["aws", "AWS"] } });
    expect((await withTenant(orgId, (tx) => tx.select().from(orgProfiles)))[0]?.stack).toEqual(["AWS"]);
    await expect(updateProfile({ orgId, actor: { ...owner, role: "engineer" }, profile: { headcount: 1, stack: [] } })).rejects.toMatchObject({ code: "forbidden" });
    expect((await audit(orgId)).filter((a) => a === "profile.updated")).toHaveLength(3);
  });
});
