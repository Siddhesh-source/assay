import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { getTableName, sql } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it, inject } from "vitest";
import { createDb } from "./client";
import { newId } from "./ids";
import { MIGRATIONS_DIR, runMigrations } from "./migrate";
import * as s from "./schema";
import { closeTenantPool, withTenant } from "./tenant";

const APPEND_ONLY = ["evidence", "audit_log", "chain_heads"];
/** Append-only too, but without a created_at column for the generic check below. */
const NO_REWRITE = [...APPEND_ONLY, "policy_acceptances"];
/** Records that may be deleted (retention) but never rewritten. */
const NO_UPDATE = ["agent_runs"];
const PERMISSION_DENIED = "42501"; // also the code for an RLS WITH CHECK violation

type Fixture = { orgId: string; userId: string; integrationId: string; testRunId: string; findingId: string; documentId: string };

// One row per tenant table, in insert order. A new org_id table without an entry fails the isolation test.
const factories: [PgTable, (f: Fixture) => Record<string, unknown>][] = [
  [s.memberships, (f) => ({ orgId: f.orgId, userId: f.userId, role: "owner" })],
  [s.invites, (f) => ({ id: newId(), orgId: f.orgId, email: `${newId()}@example.com`, role: "engineer", tokenHash: Buffer.from(newId()), expiresAt: new Date(Date.now() + 864e5), invitedBy: f.userId })],
  [s.auditLog, (f) => ({ id: newId(), orgId: f.orgId, actorUserId: f.userId, action: "org.created" })],
  [s.integrations, (f) => ({ id: f.integrationId, orgId: f.orgId, kind: "github", externalRef: newId() })],
  [s.testRuns, (f) => ({ id: f.testRunId, orgId: f.orgId, integrationId: f.integrationId, testId: "GH-01", testVersion: 1, status: "fail", startedAt: new Date(), finishedAt: new Date(), summary: {} })],
  [s.evidence, (f) => ({ seq: BigInt(Date.now()), orgId: f.orgId, id: newId(), testRunId: f.testRunId, payloadKey: "k", payloadSha256: Buffer.alloc(32), prevHash: Buffer.alloc(32), hash: Buffer.alloc(32), recordedAt: new Date() })],
  [s.findings, (f) => ({ id: f.findingId, orgId: f.orgId, testId: "GH-01", resourceRef: newId(), severity: "high", firstSeenRun: f.testRunId, lastSeenRun: f.testRunId })],
  [s.remediations, (f) => ({ id: newId(), orgId: f.orgId, findingId: f.findingId })],
  [s.documents, (f) => ({ id: f.documentId, orgId: f.orgId, kind: "policy", policyKey: "access-control", title: "Access control", version: 1, body: "…" })],
  [s.questionnaireAnswers, (f) => ({ id: newId(), orgId: f.orgId, documentId: f.documentId, position: Math.floor(Math.random() * 1e9), question: "MFA?" })],
  [s.policyAcceptances, (f) => ({ id: newId(), orgId: f.orgId, documentId: f.documentId, userId: f.userId })],
  [s.slackChannels, (f) => ({ id: newId(), orgId: f.orgId, label: "#security", wrappedWebhook: Buffer.alloc(8), timezone: "UTC" })],
  [s.trustPages, (f) => ({ orgId: f.orgId })],
  [s.reportRequests, (f) => ({ id: newId(), orgId: f.orgId, name: "Buyer", email: "buyer@example.com", company: "Buyer Inc" })],
  [s.orgProfiles, (f) => ({ orgId: f.orgId, headcount: 20, stack: ["AWS"] })],
  [s.agentRuns, (f) => ({ id: newId(), orgId: f.orgId, agent: "agent.explain", promptVersion: "1", provider: "fake", model: "m", inputSha256: "0".repeat(64), output: {}, valid: true, tokensIn: 0, tokensOut: 0, latencyMs: 0 })],
  [s.chainHeads, (f) => ({ id: newId(), orgId: f.orgId, date: `20${Math.floor(10 + Math.random() * 89)}-01-01`, seq: 1n, hash: Buffer.alloc(32) })],
];
const factoryByName = new Map(factories.map(([table, make]) => [getTableName(table), { table, make }]));

let app: ReturnType<typeof createDb>;
let a: Fixture;
let b: Fixture;
let tenantTables: string[];

async function seedOrg(name: string): Promise<Fixture> {
  const f: Fixture = { orgId: newId(), userId: newId(), integrationId: newId(), testRunId: newId(), findingId: newId(), documentId: newId() };
  // orgs and users have no org_id: plain inserts as app_user.
  await app.db.insert(s.orgs).values({ id: f.orgId, name, slug: `org-${f.orgId.slice(-12)}` });
  await app.db.insert(s.users).values({ id: f.userId, email: `${f.userId}@example.com`, name });
  await withTenant(f.orgId, async (tx) => {
    for (const [table, make] of factories) await tx.insert(table).values(make(f));
  });
  return f;
}

/** Runs `query` as org A in its own transaction; returns rows affected or the SQLSTATE it raised. */
async function asA(query: ReturnType<typeof sql>): Promise<{ rows: number } | { code: string }> {
  try {
    const result = await withTenant(a.orgId, (tx) => tx.execute(query));
    return { rows: result.rowCount ?? 0 };
  } catch (error) {
    return { code: String((error as { cause?: { code?: string } }).cause?.code ?? (error as { code?: string }).code) };
  }
}

beforeAll(async () => {
  process.env.DATABASE_URL = inject("appUrl");
  app = createDb(inject("appUrl"), { max: 2 });
  const rows = await app.db.execute<{ table_name: string }>(sql`
    select c.table_name from information_schema.columns c
    join information_schema.tables tb using (table_schema, table_name)
    where c.table_schema = 'public' and c.column_name = 'org_id' and tb.table_type = 'BASE TABLE'
    order by 1`);
  tenantTables = rows.rows.map((r) => r.table_name);
  a = await seedOrg("Org A");
  b = await seedOrg("Org B");
});

afterAll(async () => {
  await app.close();
  await closeTenantPool();
});

describe("row-level security", () => {
  it("connects as app_user: not a superuser, no BYPASSRLS, owns no table", async () => {
    const { rows } = await app.db.execute<{ rolsuper: boolean; rolbypassrls: boolean; owned: number }>(sql`
      select rolsuper, rolbypassrls,
             (select count(*)::int from pg_tables where schemaname = 'public' and tableowner = current_user) as owned
      from pg_roles where rolname = current_user and current_user = 'app_user'`);
    expect(rows).toEqual([{ rolsuper: false, rolbypassrls: false, owned: 0 }]);
  });

  it("every table with org_id has forced RLS and a tenant_isolation policy", async () => {
    const { rows } = await app.db.execute<{ table_name: string }>(sql`
      select c.table_name from information_schema.columns c
      join information_schema.tables tb using (table_schema, table_name)
      join pg_class k on k.oid = format('public.%I', c.table_name)::regclass
      where c.table_schema = 'public' and c.column_name = 'org_id' and tb.table_type = 'BASE TABLE'
        and not (k.relrowsecurity and k.relforcerowsecurity and exists (
          select from pg_policies p
          where p.schemaname = 'public' and p.tablename = c.table_name and p.policyname = 'tenant_isolation'))`);
    expect(rows.map((r) => r.table_name), "tables without forced RLS + tenant_isolation").toEqual([]);
    expect(tenantTables.length).toBeGreaterThanOrEqual(10);
  });

  it("has a factory for every tenant table", () => {
    expect(tenantTables.filter((t) => !factoryByName.has(t)), "add these to the factory map").toEqual([]);
  });

  it.each([...factoryByName.keys()].sort())("%s: org A cannot read, change or create org B rows", async (name) => {
    const t = sql.identifier(name);
    expect(await asA(sql`select 1 from ${t} where org_id = ${a.orgId}`)).toEqual({ rows: 1 }); // not vacuous
    expect(await asA(sql`select 1 from ${t} where org_id = ${b.orgId}`)).toEqual({ rows: 0 });
    expect(await asA(sql`select 1 from ${t}`)).toEqual({ rows: 1 });

    const writeDenied = NO_REWRITE.includes(name) ? { code: PERMISSION_DENIED } : { rows: 0 };
    const updateDenied = NO_UPDATE.includes(name) ? { code: PERMISSION_DENIED } : writeDenied;
    expect(await asA(sql`update ${t} set org_id = org_id where org_id = ${b.orgId}`)).toEqual(updateDenied);
    expect(await asA(sql`delete from ${t} where org_id = ${b.orgId}`)).toEqual(writeDenied);

    const factory = factoryByName.get(name);
    if (!factory) throw new Error(`no factory for ${name}`);
    await expect(withTenant(a.orgId, (tx) => tx.insert(factory.table).values(factory.make(b)))).rejects.toMatchObject({
      cause: { code: PERMISSION_DENIED },
    });
  });

  it.each(APPEND_ONLY)("%s is append-only: UPDATE and DELETE of its own rows are denied", async (name) => {
    const t = sql.identifier(name);
    expect(await asA(sql`update ${t} set created_at = created_at`)).toEqual({ code: PERMISSION_DENIED });
    expect(await asA(sql`delete from ${t}`)).toEqual({ code: PERMISSION_DENIED });
    expect(await asA(sql`truncate ${t}`)).toEqual({ code: PERMISSION_DENIED });
  });

  it("with no tenant set, every tenant table reads as empty (also on a reused connection)", async () => {
    const client = new pg.Client({ connectionString: inject("appUrl") });
    await client.connect();
    try {
      for (const name of tenantTables) {
        const { rows } = await client.query(`select count(*)::int as n from ${pg.escapeIdentifier(name)}`);
        expect(rows[0], name).toEqual({ n: 0 });
      }
      // After a transaction-local set_config, the setting reads '' rather than null.
      await client.query("begin");
      await client.query("select set_config('app.org_id', $1, true)", [a.orgId]);
      await client.query("commit");
      const { rows } = await client.query("select count(*)::int as n from memberships");
      expect(rows[0]).toEqual({ n: 0 });
    } finally {
      await client.end();
    }
  });

  it("only the definer lookups cross tenants, keyed by user id or invite hash", async () => {
    const { rows } = await app.db.execute<{ org_id: string }>(sql`select org_id from user_orgs(${b.userId})`);
    expect(rows).toEqual([{ org_id: b.orgId }]);
    const invites = await withTenant(b.orgId, (tx) => tx.select({ tokenHash: s.invites.tokenHash }).from(s.invites));
    const found = await app.db.execute<{ org: string }>(sql`select invite_org_id(${invites[0]?.tokenHash}) as org`);
    expect(found.rows).toEqual([{ org: b.orgId }]);
  });

  it("migrations are idempotent: a second run and a re-run of 0002_rls.sql succeed", async () => {
    await runMigrations(inject("migratorUrl"));
    const rls = await readFile(join(MIGRATIONS_DIR, "0002_rls.sql"), "utf8");
    const migrator = new pg.Client({ connectionString: inject("migratorUrl") });
    await migrator.connect();
    try {
      await migrator.query(rls);
      await migrator.query(rls);
    } finally {
      await migrator.end();
    }
    expect(await asA(sql`select 1 from evidence`)).toEqual({ rows: 1 });
  });
});
