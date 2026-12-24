// Real Postgres for integration tests (TDD: no Postgres mocks; they hide RLS bugs).
// CI: a Testcontainers postgres:18 container. Without Docker: set TEST_DATABASE_URL
// to a superuser URL on a server we may create databases on; each run gets its own database.
import { randomBytes } from "node:crypto";
import pg from "pg";
import { createDb, type Db } from "./client";
import { runMigrations } from "./migrate";

// Throwaway test servers only; production sets these roles' passwords outside the repo.
const MIGRATOR_PASSWORD = "migrator-test-only";
const APP_USER_PASSWORD = "app-user-test-only";

export type TestDatabase = {
  /** app_user: what app code and tests use. RLS applies. */
  appUrl: string;
  /** migrator: owns the tables. Only for migrations and seeding. */
  migratorUrl: string;
  db: Db;
  stop: () => Promise<void>;
};

export async function startTestDatabase(): Promise<TestDatabase> {
  const serverUrl = process.env.TEST_DATABASE_URL;
  const server = serverUrl ? { url: serverUrl, stop: async () => {} } : await startContainer();
  const name = `assay_test_${randomBytes(6).toString("hex")}`;
  const { appUrl, migratorUrl } = await createAppDatabase(server.url, name);
  const handle = createDb(appUrl, { max: 4 });
  return {
    appUrl,
    migratorUrl,
    db: handle.db,
    stop: async () => {
      await handle.close();
      await admin(server.url, `drop database if exists ${name} with (force)`);
      await server.stop();
    },
  };
}

/**
 * As a superuser on `adminUrl`: ensures the migrator role, (re)creates database `name`
 * owned by migrator, migrates it as migrator and lets app_user log in.
 */
export async function createAppDatabase(adminUrl: string, name: string): Promise<{ appUrl: string; migratorUrl: string }> {
  if (!/^assay_(test|e2e)[a-z0-9_]*$/.test(name)) throw new Error(`Refusing to reset "${name}": test databases are named assay_test* or assay_e2e*`);
  // Roles are server-wide: parallel test files on one server would race on create/alter role
  // ("tuple concurrently updated"). Setup is quick, so take turns.
  const lock = new pg.Client({ connectionString: adminUrl });
  await lock.connect();
  try {
    await lock.query("select pg_advisory_lock(hashtext('assay:test-database-setup'))");
    await admin(
      adminUrl,
      `do $$ begin
         if not exists (select from pg_roles where rolname = 'migrator') then
           create role migrator login createrole password '${MIGRATOR_PASSWORD}';
         end if;
       end $$`,
      `drop database if exists ${name} with (force)`,
      `create database ${name} owner migrator`,
    );
    const migratorUrl = withCredentials(adminUrl, "migrator", MIGRATOR_PASSWORD, name);
    await runMigrations(migratorUrl);
    await admin(adminUrl, `alter role app_user login password '${APP_USER_PASSWORD}'`);
    return { appUrl: withCredentials(adminUrl, "app_user", APP_USER_PASSWORD, name), migratorUrl };
  } finally {
    await lock.end(); // ending the session releases the lock
  }
}

async function admin(url: string, ...statements: string[]) {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    for (const statement of statements) await client.query(statement);
  } finally {
    await client.end();
  }
}

function withCredentials(url: string, user: string, password: string, database: string): string {
  const u = new URL(url);
  u.username = user;
  u.password = password;
  u.pathname = `/${database}`;
  return u.toString();
}

async function startContainer() {
  const { PostgreSqlContainer } = await import("@testcontainers/postgresql");
  const container = await new PostgreSqlContainer("postgres:18-alpine").start().catch((error: unknown) => {
    throw new Error("Integration tests need Docker (Testcontainers) or TEST_DATABASE_URL pointing at a Postgres server.", {
      cause: error,
    });
  });
  return { url: container.getConnectionUri(), stop: async () => void (await container.stop()) };
}

/** Backdates someone's sessions, as if `seconds` had passed since they signed in or since they expired. */
export async function ageSessions(connectionString: string, email: string, what: "signed in" | "expired", seconds: number): Promise<number> {
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    const column = what === "expired" ? "expires_at" : "created_at";
    const { rowCount } = await client.query(`update sessions set ${column} = now() - make_interval(secs => $2) where user_id = (select id from users where email = $1)`, [email, seconds]);
    return rowCount ?? 0;
  } finally {
    await client.end();
  }
}
