import { createFakeProvider, type FakeReply } from "@assay/ai";
import { policyByKey } from "@assay/ai/policies";
import { agentRuns, closeTenantPool, documents, integrations, newId, orgProfiles, orgs, testRuns, withTenant } from "@assay/db";
import { startTestDatabase, type TestDatabase } from "@assay/db/testing";
import { appendEvidence, createMemoryStorage } from "@assay/ledger";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { draftPolicy } from "./policy";

let testDb: TestDatabase;
const storage = createMemoryStorage();
const template = policyByKey("business-continuity");
if (!template) throw new Error("catalogue changed");

beforeAll(async () => {
  testDb = await startTestDatabase();
  process.env.DATABASE_URL = testDb.appUrl;
});
afterAll(async () => {
  await closeTenantPool();
  await testDb?.stop();
});

/** An org with a profile, an AWS integration, one AWS-08 run with evidence, and a drafting version. */
async function seed() {
  const orgId = newId();
  const integrationId = newId();
  const documentId = newId();
  await testDb.db.insert(orgs).values({ id: orgId, name: "Acme", slug: `acme-${orgId.slice(-12)}` });
  await withTenant(orgId, async (tx) => {
    await tx.insert(orgProfiles).values({ orgId, headcount: 18, stack: ["AWS", "GitHub"] });
    await tx.insert(integrations).values({ id: integrationId, orgId, kind: "aws", externalRef: newId(), status: "active" });
    const runId = newId();
    const at = new Date("2026-12-17T09:00:00Z");
    await tx.insert(testRuns).values({ id: runId, orgId, integrationId, testId: "AWS-08", testVersion: 1, status: "pass", startedAt: at, finishedAt: at, summary: {} });
    const results = ["orders", "billing"].map((db) => ({ resourceRef: `arn:aws:rds:ap-south-1:1:db:${db}`, status: "pass", reason: "ok", observed: { backupRetentionPeriod: 14, engine: "postgres", tags: ["a"] } }));
    await appendEvidence(tx, { orgId, testRunId: runId, recordedAt: at, payload: { test: "AWS-08", status: "pass", results } }, storage);
    await tx.insert(documents).values({ id: documentId, orgId, kind: "policy", policyKey: "business-continuity", title: template?.title ?? "", version: 1, body: "", status: "drafting", author: "agent" });
  });
  return { orgId, documentId };
}

const claims = (backups: Record<string, unknown>[], headings: readonly string[] = template?.outline ?? []) =>
  JSON.stringify({
    title: "Backup and Disaster Recovery Policy",
    sections: headings.map((heading) => ({
      heading,
      sentences: heading === "Backups" ? backups : [{ kind: "question", text: "This applies to production data", question: "Which systems are in scope?" }],
    })),
  });
const backedUp = { kind: "fact", text: "We keep automated database backups for 14 days", cites: ["E3"], quote: "backupRetentionPeriod=14" };
const verdicts = (v: Record<string, string>) => JSON.stringify({ verdicts: Object.entries(v).map(([id, verdict]) => ({ id, verdict, reason: "x" })) });
/** One scripted provider for every tier: replies are consumed in call order across the pipeline's agents. */
const models = (replies: FakeReply[]) => {
  const provider = createFakeProvider(replies);
  return () => provider;
};
const load = async (orgId: string, id: string) => (await withTenant(orgId, (tx) => tx.select().from(documents).where(eq(documents.id, id))))[0];

describe("agent.policy", () => {
  it("drafts from the real settings and stores the citations it was allowed", async () => {
    const { orgId, documentId } = await seed();
    const replies: FakeReply[] = [
      (req) => {
        const user = req.messages.find((m) => m.role === "user")?.content ?? "";
        expect(user).toContain('[E3] AWS check AWS-08 "RDS automated backups on, retention at least 7 days" passed on 2 of 2 resources');
        expect(user).toContain("Observed: backupRetentionPeriod=14, engine=postgres.");
        expect(user).not.toContain("tags");
        return claims([backedUp]);
      },
      verdicts({ "s1.0": "supported" }),
    ];
    expect(await draftPolicy({ storage, models: models(replies) }, { orgId, documentId })).toEqual({ drafted: true });
    const doc = await load(orgId, documentId);
    expect(doc).toMatchObject({ status: "draft", openQuestions: ["Which systems are in scope?"], error: null });
    expect(doc?.sections.find((s) => s.heading === "Backups")?.body_md).toBe("We keep automated database backups for 14 days [E3].");
    expect(doc?.citations).toMatchObject([
      { id: "E1", source: { kind: "profile" } },
      { id: "E2", source: { kind: "integration", integration: "aws" } },
      { id: "E3", source: { kind: "test", testId: "AWS-08", status: "pass", seq: "1" } },
    ]);
    expect(doc?.body).toContain("## Backups");
    const runs = await withTenant(orgId, (tx) => tx.select().from(agentRuns));
    expect(runs.map((r) => [r.agent, r.valid]).sort()).toEqual([
      ["agent.policy", true],
      ["agent.policy-check", true],
    ]);
    // Run again: the version isn't drafting any more, so nothing changes.
    expect(await draftPolicy({ storage, models: models([]) }, { orgId, documentId })).toEqual({ skipped: "not a drafting policy version" });
  });

  it("keeps the draft when a sentence can't be backed, asking the owner instead", async () => {
    const { orgId, documentId } = await seed();
    const invented = { kind: "fact", text: "Backups are copied to Google Cloud", cites: ["E3"], quote: "RDS automated backups on" };
    const repair = JSON.stringify({ fixes: [{ id: "s1.0", action: "question", sentence: { kind: "question", text: "Backups are copied off our main account", question: "Where are backup copies kept?" } }] });
    expect(await draftPolicy({ storage, models: models([claims([invented]), repair]) }, { orgId, documentId })).toEqual({ drafted: true });
    const doc = await load(orgId, documentId);
    expect(doc?.status).toBe("draft");
    expect(doc?.sections.find((s) => s.heading === "Backups")?.body_md).toBe("Backups are copied off our main account [OWNER TO CONFIRM: Where are backup copies kept?].");
    expect(doc?.openQuestions).toEqual(["Which systems are in scope?", "Where are backup copies kept?"]);
  });

  it("fails the version when the agent can't follow the outline", async () => {
    const { orgId, documentId } = await seed();
    const noBackups = claims([backedUp], (template?.outline ?? []).filter((h) => h !== "Backups"));
    expect(await draftPolicy({ storage, models: models([noBackups, noBackups]) }, { orgId, documentId })).toEqual({ failed: "no valid draft" });
    const doc = await load(orgId, documentId);
    expect(doc?.status).toBe("failed");
    expect(doc?.error).toMatch(/^The agent couldn't write a draft with this policy's sections, so nothing was saved\..*missing: Backups/);
  });

  it("fails plainly without a model, and still drafts when the evidence store is unavailable", async () => {
    const first = await seed();
    expect(await draftPolicy({ storage, models: null }, first)).toEqual({ failed: "no model configured" });
    expect((await load(first.orgId, first.documentId))?.error).toContain("No model is configured");

    const second = await seed();
    const replies: FakeReply[] = [
      (req) => {
        const user = req.messages.find((m) => m.role === "user")?.content ?? "";
        expect(user).toContain("passed in the latest automated check (2026-12-17).\n");
        return claims([{ kind: "fact", text: "Automated backups are on for our databases", cites: ["E3"], quote: "RDS automated backups on" }]);
      },
      verdicts({ "s1.0": "supported" }),
    ];
    expect(await draftPolicy({ storage: null, models: models(replies) }, second)).toEqual({ drafted: true });
  });
});
