import { sql } from "drizzle-orm";
import { bigint, boolean, check, date, index, integer, jsonb, pgTable, primaryKey, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { users } from "./auth";
import { bytea } from "./bytea";
import { orgs } from "./orgs";

// Columns follow docs/tdd.md "Data model and row-level security", plus id, org_id, created_at.
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const orgId = () =>
  uuid("org_id")
    .notNull()
    .references(() => orgs.id);

export const integrations = pgTable(
  "integrations",
  {
    id: uuid("id").primaryKey(),
    orgId: orgId(),
    kind: text("kind").$type<"aws" | "github" | "google">().notNull(),
    externalRef: text("external_ref").notNull(),
    status: text("status").$type<"pending" | "active" | "error" | "revoked">().notNull().default("pending"),
    wrappedSecret: bytea("wrapped_secret"),
    config: jsonb("config").$type<Record<string, unknown>>().notNull().default({}),
    lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    unique().on(t.orgId, t.kind, t.externalRef),
    check("integrations_kind", sql`${t.kind} in ('aws', 'github', 'google')`),
    check("integrations_status", sql`${t.status} in ('pending', 'active', 'error', 'revoked')`),
  ],
);

/** Seeded, shared by every org: no org_id. */
export const controls = pgTable("controls", {
  id: uuid("id").primaryKey(),
  code: text("code").notNull().unique(), // e.g. CC6.1
  name: text("name").notNull(),
  createdAt: createdAt(),
});

/** Seeded. A new version is a new row. */
export const controlTests = pgTable(
  "control_tests",
  {
    id: uuid("id").primaryKey(),
    testId: text("test_id").notNull(), // e.g. AWS-03
    version: integer("version").notNull(),
    controlId: uuid("control_id")
      .notNull()
      .references(() => controls.id),
    severity: text("severity").$type<Severity>().notNull(),
    createdAt: createdAt(),
  },
  (t) => [unique().on(t.testId, t.version), check("control_tests_severity", severityCheck(t.severity))],
);

export type Severity = "critical" | "high" | "medium" | "low";
const severityCheck = (column: unknown) => sql`${column} in ('critical', 'high', 'medium', 'low')`;

export const testRuns = pgTable(
  "test_runs",
  {
    id: uuid("id").primaryKey(),
    orgId: orgId(),
    integrationId: uuid("integration_id")
      .notNull()
      .references(() => integrations.id),
    testId: text("test_id").notNull(),
    testVersion: integer("test_version").notNull(),
    status: text("status").$type<"pass" | "fail" | "error" | "not_applicable">().notNull(),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
    finishedAt: timestamp("finished_at", { withTimezone: true }).notNull(),
    summary: jsonb("summary").$type<Record<string, unknown>>().notNull(),
    createdAt: createdAt(),
  },
  (t) => [check("test_runs_status", sql`${t.status} in ('pass', 'fail', 'error', 'not_applicable')`)],
);

/** Hash-chained ledger. Insert-only for app_user. */
export const evidence = pgTable(
  "evidence",
  {
    seq: bigint("seq", { mode: "bigint" }).notNull(),
    orgId: orgId(),
    id: uuid("id").notNull().unique(),
    testRunId: uuid("test_run_id")
      .notNull()
      .references(() => testRuns.id),
    payloadKey: text("payload_key").notNull(),
    payloadSha256: bytea("payload_sha256").notNull(),
    prevHash: bytea("prev_hash").notNull(),
    hash: bytea("hash").notNull(),
    recordedAt: timestamp("recorded_at", { withTimezone: true }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.orgId, t.seq] })],
);

export const findings = pgTable(
  "findings",
  {
    id: uuid("id").primaryKey(),
    orgId: orgId(),
    testId: text("test_id").notNull(),
    resourceRef: text("resource_ref").notNull(),
    severity: text("severity").$type<Severity>().notNull(),
    status: text("status").$type<"open" | "fix_proposed" | "resolved" | "accepted_risk">().notNull().default("open"),
    firstSeenRun: uuid("first_seen_run")
      .notNull()
      .references(() => testRuns.id),
    lastSeenRun: uuid("last_seen_run")
      .notNull()
      .references(() => testRuns.id),
    resolvedByRun: uuid("resolved_by_run").references(() => testRuns.id),
    /** agent.explain's output (packages/ai explainer schema); null until explained. */
    explanation: jsonb("explanation").$type<Record<string, unknown>>(),
    explainedAt: timestamp("explained_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    unique().on(t.orgId, t.testId, t.resourceRef),
    check("findings_severity", severityCheck(t.severity)),
    check("findings_status", sql`${t.status} in ('open', 'fix_proposed', 'resolved', 'accepted_risk')`),
  ],
);

export type RemediationStatus = "requested" | "proposed" | "needs_human" | "approved" | "rejected" | "merged";
export type RemediationChange = { path: string; before: string; after: string; created: boolean; blobSha: string | null };
export type RemediationCheckResult = { name: string; status: "pass" | "fail" | "skipped"; detail: string };

export const remediations = pgTable(
  "remediations",
  {
    id: uuid("id").primaryKey(),
    orgId: orgId(),
    findingId: uuid("finding_id")
      .notNull()
      .references(() => findings.id),
    /**
     * requested: asked for, not drafted yet. agent.remediate leaves it proposed (a diff to review)
     * or needs_human (reason says why). Approving opens the PR; rejected is "discarded" in the UI.
     */
    status: text("status").$type<RemediationStatus>().notNull().default("proposed"),
    requestedBy: uuid("requested_by").references(() => users.id),
    /** The GitHub integration, repository and commit the proposal was drafted against. */
    integrationId: uuid("integration_id").references(() => integrations.id),
    repository: text("repository"),
    baseBranch: text("base_branch"),
    baseSha: text("base_sha"),
    /** Whole files before and after, with each original blob sha, so approval can refuse a moved file. */
    changes: jsonb("changes").$type<RemediationChange[]>(),
    /** Guardrail and Terraform results the reviewer sees. */
    checks: jsonb("checks").$type<RemediationCheckResult[]>(),
    prTitle: text("pr_title"),
    prBody: text("pr_body"),
    risk: text("risk").$type<"low" | "medium" | "high">(),
    reason: text("reason"),
    branch: text("branch"),
    prNumber: integer("pr_number"),
    prUrl: text("pr_url"),
    approvedBy: uuid("approved_by").references(() => users.id),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    check("remediations_status", sql`${t.status} in ('requested', 'proposed', 'needs_human', 'approved', 'rejected', 'merged')`),
    check("remediations_risk", sql`${t.risk} is null or ${t.risk} in ('low', 'medium', 'high')`),
  ],
);

export const DOCUMENT_STATUSES = ["drafting", "draft", "failed", "approved"] as const;
export type DocumentStatus = (typeof DOCUMENT_STATUSES)[number];

/**
 * Versioned: a new version is a new row. A policy version is drafted by the agent (drafting, then
 * draft or failed) or saved by a person (draft); a person approves it. Only status, the agent's
 * output on a drafting row, and the approval fields change after insert.
 */
export const documents = pgTable(
  "documents",
  {
    id: uuid("id").primaryKey(),
    orgId: orgId(),
    kind: text("kind").$type<"policy" | "questionnaire_answer">().notNull(),
    title: text("title").notNull(),
    version: integer("version").notNull(),
    body: text("body").notNull(),
    citations: jsonb("citations").$type<unknown[]>().notNull().default([]),
    /** Which of the standard policies this is (policies only). */
    policyKey: text("policy_key"),
    status: text("status").$type<DocumentStatus>().notNull().default("draft"),
    /** [{ heading, body_md }] for policies. */
    sections: jsonb("sections").$type<{ heading: string; body_md: string }[]>().notNull().default([]),
    openQuestions: jsonb("open_questions").$type<string[]>().notNull().default([]),
    author: text("author").$type<"agent" | "human">().notNull().default("human"),
    createdBy: uuid("created_by").references(() => users.id),
    approvedBy: uuid("approved_by").references(() => users.id),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    /** Why the agent couldn't draft it, in plain words. */
    error: text("error"),
    createdAt: createdAt(),
  },
  (t) => [
    check("documents_kind", sql`${t.kind} in ('policy', 'questionnaire_answer')`),
    check("documents_status", sql`${t.status} in ('drafting', 'draft', 'failed', 'approved')`),
    check("documents_author", sql`${t.author} in ('agent', 'human')`),
    check("documents_policy_key", sql`(${t.kind} = 'policy') = (${t.policyKey} is not null)`),
    unique("documents_policy_version").on(t.orgId, t.policyKey, t.version),
  ],
);

/** What the policy agent knows about the company beyond its integrations. One row per org. */
export const orgProfiles = pgTable("org_profiles", {
  orgId: uuid("org_id")
    .primaryKey()
    .references(() => orgs.id),
  headcount: integer("headcount"),
  stack: jsonb("stack").$type<string[]>().notNull().default([]),
  updatedBy: uuid("updated_by").references(() => users.id),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Daily published head of each org's evidence chain. Insert-only for app_user. */
export const chainHeads = pgTable(
  "chain_heads",
  {
    id: uuid("id").primaryKey(),
    orgId: orgId(),
    date: date("date").notNull(),
    seq: bigint("seq", { mode: "bigint" }).notNull(),
    hash: bytea("hash").notNull(),
    createdAt: createdAt(),
  },
  (t) => [unique().on(t.orgId, t.date)],
);

/**
 * One row per model call (docs/tdd.md "Agent run table"). The prompt is stored only as its sha256.
 * app_user may insert, read and delete (90-day retention), never update.
 */
export const agentRuns = pgTable(
  "agent_runs",
  {
    id: uuid("id").primaryKey(),
    orgId: orgId(),
    agent: text("agent").notNull(),
    promptVersion: text("prompt_version").notNull(),
    provider: text("provider").notNull(),
    model: text("model").notNull(),
    inputSha256: text("input_sha256").notNull(),
    output: jsonb("output").$type<unknown>().notNull(),
    valid: boolean("valid").notNull(),
    tokensIn: integer("tokens_in").notNull(),
    tokensOut: integer("tokens_out").notNull(),
    latencyMs: integer("latency_ms").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index("agent_runs_org_created").on(t.orgId, t.createdAt),
    check("agent_runs_input_sha256", sql`${t.inputSha256} ~ '^[0-9a-f]{64}$'`),
  ],
);
