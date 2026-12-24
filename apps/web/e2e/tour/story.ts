// What the agents and connectors leave behind for the demo company, so each screen has something
// real-looking to show. Everything here is made up; the shapes are the ones the worker writes.
import { documents, findings, integrations, newId, notifyEvent, questionnaireAnswers, remediations, testRuns, withTenant } from "@assay/db";
import { createQuestionnaire } from "@assay/documents";

type Explained = { headline: string; why_it_matters: string; what_we_saw: string; auditor_angle: string; effort: "minutes" | "hours" | "days" };

const EXPLAINED: Record<string, Explained> = {
  "AWS-04": {
    headline: "Database storage isn't encrypted",
    why_it_matters: "Anyone who gets hold of a snapshot or a disk can read the data in it. Encryption can't be switched on in place, so the longer it waits, the bigger the move.",
    what_we_saw: "storageEncrypted is false on this instance.",
    auditor_angle: "CC6.1: auditors ask how customer data is protected at rest and expect every production database to be covered.",
    effort: "hours",
  },
  "AWS-05": {
    headline: "Bucket can be made public",
    why_it_matters: "One wrong bucket policy would put these objects on the open internet. Blocking public access makes that mistake impossible.",
    what_we_saw: "blockPublicPolicy and restrictPublicBuckets are both false, so a policy could open it up.",
    auditor_angle: "CC6.1 and CC6.6: auditors look for a setting that prevents public access, not a promise that nobody will turn it on.",
    effort: "minutes",
  },
  "AWS-08": {
    headline: "Database backups are kept for too short a time",
    why_it_matters: "If bad data goes unnoticed for a few days, there would be no clean copy left to restore.",
    what_we_saw: "backupRetentionPeriod is under the 7 days this check asks for.",
    auditor_angle: "A1.2: auditors ask for proof that backups exist and reach back far enough to be useful.",
    effort: "minutes",
  },
};

const before = 'resource "aws_s3_bucket" "public" {\n  bucket = "acme-public"\n}\n';
const block =
  '\nresource "aws_s3_bucket_public_access_block" "public" {\n  bucket                  = aws_s3_bucket.public.id\n  block_public_acls       = true\n  block_public_policy     = true\n  ignore_public_acls      = true\n  restrict_public_buckets = true\n}\n';

/** Explains the open findings and drafts one fix. Returns the finding that has it. */
export async function explainAndFix(orgId: string): Promise<string> {
  return withTenant(orgId, async (tx) => {
    const all = await tx.select().from(findings);
    const open = all.filter((f) => f.status === "open");
    const target = open.find((f) => f.testId === "AWS-05");
    if (!target) throw new Error("The demo data has no open AWS-05 finding.");
    for (const f of open) {
      const values = { ...f, explanation: EXPLAINED[f.testId] ?? null, explainedAt: new Date(), status: f.id === target.id ? ("fix_proposed" as const) : f.status };
      await tx.insert(findings).values(values).onConflictDoUpdate({ target: findings.id, set: { explanation: values.explanation, explainedAt: values.explainedAt, status: values.status } });
    }
    const githubId = newId();
    await tx.insert(integrations).values({ id: githubId, orgId, kind: "github", externalRef: "90000001", status: "active", config: { accountLogin: "northwind", accountType: "Organization" } });
    await tx.insert(remediations).values({
      id: newId(),
      orgId,
      findingId: target.id,
      status: "proposed",
      integrationId: githubId,
      repository: "northwind/infra",
      baseBranch: "main",
      baseSha: "base1",
      changes: [{ path: "infra/s3.tf", before, after: `${before}${block}`, created: false, blobSha: "blob1" }],
      checks: [
        { name: "guardrails", status: "pass", detail: "8 changed lines; exact match, allowed folders and the IAM diff all passed." },
        { name: "fmt", status: "pass", detail: "Formatted." },
        { name: "validate", status: "pass", detail: "Valid." },
      ],
      prTitle: "fix(security): block public access to acme-public",
      prBody: "## What\nAdds a public access block to the acme-public bucket.\n\n## Why\nAWS-05 failed: a bucket policy could make it public.\n\n## Rollback\nRevert this pull request.",
      risk: "low",
    });
    return target.id;
  });
}

const cite = (policyKey: string, title: string, heading: string, summary: string) => ({ id: "P1", summary, source: { kind: "policy", policyKey, title, version: 1, heading } });
const ANSWERS = [
  { status: "ready", answer: "yes", body: "Everyone signs in with multi-factor authentication, and the AWS root account has no access keys.", citations: [cite("access-control", "Access Control Policy", "Authentication", "Everyone signs in with multi-factor authentication.")], confidence: 0.95 },
  { status: "ready", answer: "yes", body: "We test restoring from backup every quarter and record the result.", citations: [cite("business-continuity", "Backup and Disaster Recovery Policy", "Restore testing", "We test a restore every quarter.")], confidence: 0.92 },
  { status: "needs_review", answer: "partial", body: "Most buckets block public access. One bucket found today does not yet; a fix is waiting for approval.", citations: [cite("access-control", "Access Control Policy", "Purpose and scope", "Covers every system with access to production data.")], confidence: 0.55, reviewReason: "The agent's confidence is 55%, under the 70% needed." },
  { status: "needs_review", answer: "unknown", body: "No source mentions cyber insurance.", citations: [], confidence: 0.9, reviewReason: "The sources don't settle this question." },
] as const;
const QUESTIONS = ["Is multi-factor authentication required for all staff?", "How often do you test restoring from backup?", "Do all S3 buckets block public access?", "Do you hold cyber insurance?"];

/** A buyer's questionnaire with two answers ready and two that need a person. Returns its id. */
export async function answerQuestions(orgId: string, userId: string): Promise<string> {
  const boss = { send: async () => null } as unknown as Parameters<typeof createQuestionnaire>[0]["boss"];
  const { id } = await createQuestionnaire({ boss, orgId, actor: { userId, role: "owner" }, input: { title: "Globex vendor review", format: "text", content: QUESTIONS.join("\n") } });
  await withTenant(orgId, async (tx) => {
    for (const row of await tx.select().from(questionnaireAnswers)) {
      const values = ANSWERS[row.position - 1];
      if (values) await tx.insert(questionnaireAnswers).values({ ...row, ...values, citations: [...values.citations] }).onConflictDoUpdate({ target: questionnaireAnswers.id, set: { ...values, citations: [...values.citations] } });
    }
    const questionnaire = (await tx.select().from(documents)).find((d) => d.id === id);
    if (questionnaire) await tx.insert(documents).values({ ...questionnaire, status: "draft" }).onConflictDoUpdate({ target: documents.id, set: { status: "draft" } });
  });
  return id;
}

/** The first AWS scan of a new org, with the live event the worker sends. */
export async function firstScan(orgId: string): Promise<void> {
  await withTenant(orgId, async (tx) => {
    const [aws] = await tx.select().from(integrations);
    if (!aws) throw new Error("Connect AWS first.");
    const at = new Date();
    const rows = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ id: newId(), orgId, integrationId: aws.id, testId: `AWS-0${n}`, testVersion: 1, status: n === 5 || n === 7 ? ("fail" as const) : ("pass" as const), startedAt: at, finishedAt: at, summary: {} }));
    await tx.insert(testRuns).values(rows);
    await notifyEvent(tx, { orgId, type: "run.finished", ids: rows.map((r) => r.id) });
  });
}
