import type { ModelProvider, Tier } from "@assay/ai";
import { createOrg, writeAudit, type Actor, type Role } from "@assay/auth";
import { AwsSnapshot } from "@assay/connectors";
import compliantJson from "@assay/controls/fixtures/compliant.json";
import noncompliantJson from "@assay/controls/fixtures/noncompliant.json";
import { findings, integrations, memberships, newId, users, withTenant } from "@assay/db";
import { acceptPolicy, approvePolicy, createQuestionnaire, savePolicyVersion, updateProfile } from "@assay/documents";
import { publishChainHead, type ObjectStorage } from "@assay/ledger";
import { requestReport, saveTrustSettings } from "@assay/trust";
import { eq } from "drizzle-orm";
import type { PgBoss } from "pg-boss";
import { explainFinding } from "../explain";
import { answerQuestionnaire } from "../questionnaire";
import { finishSync } from "../sync";
import { runTests } from "../test-run";
import { DRAFT, POLICIES, QUESTIONS } from "./content";

export const DEMO_SLUG = "northwind-demo";
const DAYS = 14;
const DAY = 86_400_000;

export type SeedDeps = { storage: ObjectStorage; models: ((tier: Tier) => ModelProvider) | null; ownerEmail: string; now?: Date };

/** Seeding runs each step itself. Queued jobs would reach the real worker, which keeps evidence elsewhere. */
const noQueue = { send: async () => null } as unknown as PgBoss;

const good = AwsSnapshot.parse(compliantJson);
const bad = AwsSnapshot.parse(noncompliantJson);
/** The story: logging gaps at first, fixed after a week, then a new bucket and database break things today. */
function snapshotFor(daysAgo: number): AwsSnapshot {
  if (daysAgo > 7) return { ...good, cloudtrail: bad.cloudtrail, guardduty: bad.guardduty };
  return daysAgo > 0 ? good : { ...good, s3: bad.s3, rds: bad.rds };
}

/** People aren't tenant data, so any tenant id will do here. */
async function ensureUser(email: string, name: string): Promise<string> {
  const [user] = await withTenant(newId(), async (tx) => {
    await tx.insert(users).values({ id: newId(), email, name }).onConflictDoNothing();
    return tx.select({ id: users.id }).from(users).where(eq(users.email, email));
  });
  if (!user) throw new Error("The user row wasn't saved.");
  return user.id;
}

/**
 * Fills one organisation with two weeks of synthetic history, through the same code the product
 * runs, so evidence, findings and the audit log agree with each other. Explanations and
 * questionnaire answers need a model and are left out without one.
 */
export async function seedDemo(deps: SeedDeps) {
  const { storage, models } = deps;
  const now = deps.now ?? new Date();
  const ownerId = await ensureUser(deps.ownerEmail.toLowerCase(), "Owner");
  const org = await createOrg({ userId: ownerId, name: "Northwind (demo data)", slug: DEMO_SLUG });
  const orgId = org.id;
  const owner: Actor = { userId: ownerId, role: "owner" };

  const engineer: Actor = { userId: await ensureUser("priya@northwind.example", "Priya"), role: "engineer" };
  const auditorId = await ensureUser("sam@auditors.example", "Sam");
  const people: { userId: string; role: Role; accessExpiresAt: Date | null }[] = [
    { ...engineer, accessExpiresAt: null },
    { userId: auditorId, role: "auditor", accessExpiresAt: new Date(now.getTime() + 30 * DAY) },
  ];
  const integrationId = newId();
  await withTenant(orgId, async (tx) => {
    await tx.insert(memberships).values(people.map((p) => ({ orgId, ...p })));
    // "error", never "active": the hourly sweep must not try to reach this made-up account.
    await tx.insert(integrations).values({ id: integrationId, orgId, kind: "aws", externalRef: good.accountId, status: "error", config: {}, lastSyncedAt: now });
    await writeAudit(tx, { orgId, actorUserId: ownerId, action: "integration.registered", targetType: "integration", targetId: integrationId, details: { kind: "aws", demo: true } });
  });

  for (let daysAgo = DAYS - 1; daysAgo >= 0; daysAgo--) {
    const at = new Date(now.getTime() - daysAgo * DAY);
    const snapshot: AwsSnapshot = { ...snapshotFor(daysAgo), takenAt: at.toISOString() };
    const synced = await finishSync({ boss: noQueue, storage }, { orgId, integrationId }, snapshot, at);
    if ("skipped" in synced) throw new Error(synced.skipped);
    await runTests({ boss: noQueue, storage, now: () => at }, { orgId, integrationId, snapshotId: synced.snapshotId });
  }
  await publishChainHead(orgId, now.toISOString().slice(0, 10));

  await updateProfile({ orgId, actor: owner, profile: { headcount: 24, stack: ["AWS", "GitHub", "Postgres"] } });
  for (const policy of [...POLICIES, DRAFT]) await savePolicyVersion({ orgId, policyKey: policy.key, actor: owner, input: { basedOn: 0, sections: policy.sections } });
  for (const { key } of POLICIES) await approvePolicy({ orgId, policyKey: key, version: 1, actor: owner });
  await acceptPolicy({ orgId, policyKey: "access-control", version: 1, actor: engineer });

  await saveTrustSettings({
    orgId,
    actor: owner,
    settings: { published: true, headline: "Your data, looked after.", intro: "Northwind is a made-up company. This page shows what a buyer would see.", showControls: true, showLastVerified: true, showPolicies: true, acceptRequests: true },
  });
  await requestReport(DEMO_SLUG, { name: "Dana", email: "dana@globex.example", company: "Globex", message: "We need this for our vendor review.", website: "" }, now);

  const open = await withTenant(orgId, (tx) => tx.select({ id: findings.id }).from(findings).where(eq(findings.status, "open")));
  let explained = 0;
  let answered = 0;
  if (models) {
    for (const { id } of open) if ("explained" in (await explainFinding({ storage, models }, { orgId, findingId: id }))) explained++;
    const { id } = await createQuestionnaire({ boss: noQueue, orgId, actor: owner, input: { title: "Globex vendor review", format: "text", content: QUESTIONS.join("\n") } });
    const result = await answerQuestionnaire({ boss: noQueue, storage, models }, { orgId, documentId: id });
    if ("answered" in result) answered = result.answered;
  }
  return { orgId, slug: DEMO_SLUG, evidence: DAYS * 8, openFindings: open.length, explained, answered };
}
