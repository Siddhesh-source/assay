// Real Postgres for integration tests (TDD: no Postgres mocks; they hide RLS bugs).
// CI: a Testcontainers postgres:18 container. Without Docker: set TEST_DATABASE_URL
// to a server we may create databases on; each run gets its own throwaway database.
import { randomBytes } from "node:crypto";
import pg from "pg";
import { createDb, type Db } from "./client";
import { runMigrations } from "./migrate";

export type TestDatabase = { url: string; db: Db; stop: () => Promise<void> };

export async function startTestDatabase(): Promise<TestDatabase> {
  const serverUrl = process.env.TEST_DATABASE_URL;
  const { url, dispose } = serverUrl ? await createThrowawayDatabase(serverUrl) : await startContainer();
  await runMigrations(url);
  const handle = createDb(url, { max: 4 });
  return {
    url,
    db: handle.db,
    stop: async () => {
      await handle.close();
      await dispose();
    },
  };
}

async function createThrowawayDatabase(serverUrl: string) {
  const name = `assay_test_${randomBytes(6).toString("hex")}`;
  const admin = new pg.Client({ connectionString: serverUrl });
  await admin.connect();
  await admin.query(`create database ${name}`);
  await admin.end();
  const url = new URL(serverUrl);
  url.pathname = `/${name}`;
  return {
    url: url.toString(),
    dispose: async () => {
      const client = new pg.Client({ connectionString: serverUrl });
      await client.connect();
      await client.query(`drop database if exists ${name} with (force)`);
      await client.end();
    },
  };
}

async function startContainer() {
  const { PostgreSqlContainer } = await import("@testcontainers/postgresql");
  const container = await new PostgreSqlContainer("postgres:18-alpine").start().catch((error: unknown) => {
    throw new Error(
      "Integration tests need Docker (Testcontainers) or TEST_DATABASE_URL pointing at a Postgres server.",
      { cause: error },
    );
  });
  return { url: container.getConnectionUri(), dispose: async () => void (await container.stop()) };
}

/**
 * Drops and recreates the database in `url`, then migrates it: a clean slate for an e2e run.
 * Only for databases named assay_e2e*, so a wrong URL can't wipe real data.
 */
export async function recreateE2eDatabase(url: string): Promise<void> {
  const target = new URL(url);
  const name = target.pathname.slice(1);
  if (!/^assay_e2e[a-z0-9_]*$/.test(name)) throw new Error(`Refusing to reset "${name}": e2e databases are named assay_e2e*`);
  const admin = new URL(url);
  admin.pathname = "/postgres";
  const client = new pg.Client({ connectionString: admin.toString() });
  await client.connect();
  try {
    await client.query(`drop database if exists ${name} with (force)`);
    await client.query(`create database ${name}`);
  } finally {
    await client.end();
  }
  await runMigrations(url);
}
