import { sql } from "drizzle-orm";
import {
  check,
  index,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { users } from "./auth";
import { bytea } from "./bytea";

export const ROLES = ["owner", "admin", "engineer", "auditor"] as const;
export type Role = (typeof ROLES)[number];

const roleCheck = (column: unknown) => sql`${column} in ('owner', 'admin', 'engineer', 'auditor')`;

export const orgs = pgTable(
  "orgs",
  {
    id: uuid("id").primaryKey(),
    name: text("name").notNull(),
    slug: text("slug").notNull().unique(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("orgs_slug_format", sql`${t.slug} ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(${t.slug}) between 3 and 40`),
  ],
);

export const memberships = pgTable(
  "memberships",
  {
    orgId: uuid("org_id")
      .notNull()
      .references(() => orgs.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: text("role").$type<Role>().notNull(),
    /** Required for auditors; access ends at this time. */
    accessExpiresAt: timestamp("access_expires_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.orgId, t.userId] }),
    index("memberships_user_id_idx").on(t.userId),
    check("memberships_role", roleCheck(t.role)),
    check("memberships_auditor_expiry", sql`${t.role} <> 'auditor' or ${t.accessExpiresAt} is not null`),
  ],
);

export const invites = pgTable(
  "invites",
  {
    id: uuid("id").primaryKey(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => orgs.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    role: text("role").$type<Role>().notNull(),
    /** Carried to the membership; required for auditors. */
    accessExpiresAt: timestamp("access_expires_at", { withTimezone: true }),
    /** sha256 of the token. The raw token is never stored. */
    tokenHash: bytea("token_hash").notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    invitedBy: uuid("invited_by")
      .notNull()
      .references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("invites_org_id_idx").on(t.orgId),
    check("invites_role", roleCheck(t.role)),
    check("invites_email_lowercase", sql`${t.email} = lower(${t.email})`),
    check("invites_auditor_expiry", sql`${t.role} <> 'auditor' or ${t.accessExpiresAt} is not null`),
  ],
);

export const AUDIT_ACTIONS = [
  "org.created",
  "member.invited",
  "invite.accepted",
  "member.role_changed",
  "member.removed",
  "integration.registered",
  "integration.verified",
  "integration.verify_failed",
  "integration.scan_requested",
  "integration.revoked",
  "integration.departed_updated",
  "integration.iac_folders_updated",
  "remediation.requested",
  "remediation.approved",
  "remediation.discarded",
  "remediation.pr_opened",
  "remediation.merged",
  "auditor.request",
  "evidence.viewed",
  "evidence.exported",
  "ledger.verified",
  "policy.draft_requested",
  "policy.edited",
  "policy.approved",
  "profile.updated",
  "policy.accepted",
  "questionnaire.created",
  "questionnaire.answer_reviewed",
  "questionnaire.exported",
  "slack.connected",
  "slack.disconnected",
  "trust_page.updated",
] as const;
export type AuditAction = (typeof AUDIT_ACTIONS)[number];

/** Append-only for app_user (0002_rls.sql revokes update, delete, truncate). */
export const auditLog = pgTable(
  "audit_log",
  {
    id: uuid("id").primaryKey(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => orgs.id, { onDelete: "cascade" }),
    actorUserId: uuid("actor_user_id").references(() => users.id, { onDelete: "set null" }),
    action: text("action").$type<AuditAction>().notNull(),
    targetType: text("target_type"),
    targetId: text("target_id"),
    details: jsonb("details").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("audit_log_org_id_created_at_idx").on(t.orgId, t.createdAt)],
);
