import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createDb, type DbHandle } from "./client";
import { MIGRATIONS_DIR, runMigrations } from "./migrate";
import { startTestDatabase, type TestDatabase } from "./testing";

type Journal = { entries: { idx: number; when: number; tag: string }[] };
const readJournal = async (dir: string) => JSON.parse(await readFile(join(dir, "meta/_journal.json"), "utf8")) as Journal;

let testDb: TestDatabase;
let owner: DbHandle;
let old: string;

beforeAll(async () => {
  testDb = await startTestDatabase();
  owner = createDb(testDb.migratorUrl, { max: 1 });
  old = await mkdtemp(join(tmpdir(), "assay-migrations-"));
});
afterAll(async () => {
  await owner?.close();
  await testDb?.stop();
  if (old) await rm(old, { recursive: true, force: true });
});
beforeEach(async () => {
  for (const schema of ["public", "drizzle", "pgboss"]) await owner.db.execute(sql.raw(`drop schema if exists ${schema} cascade`));
  await owner.db.execute(sql`create schema public`);
});

/** The folder as first published: 0008 stamped before 0007, up to and including migration `last`. */
async function published(last: number) {
  await cp(MIGRATIONS_DIR, old, { recursive: true, force: true });
  const journal = await readJournal(MIGRATIONS_DIR);
  journal.entries = journal.entries.filter((e) => e.idx <= last).map((e) => (e.idx === 8 ? { ...e, when: 1797533934969 } : e));
  await writeFile(join(old, "meta/_journal.json"), JSON.stringify(journal));
  return old;
}
const count = async (query: ReturnType<typeof sql>) => (await owner.db.execute<{ n: number }>(query)).rows[0]?.n;
const applied = () => count(sql`select count(*)::int as n from drizzle.__drizzle_migrations`);
const profiles = () => count(sql`select count(*)::int as n from pg_tables where schemaname = 'public' and tablename = 'org_profiles'`);

describe("migrations", () => {
  it("are stamped in the order they are numbered, or the migrator skips one for good", async () => {
    const stamps = (await readJournal(MIGRATIONS_DIR)).entries.map((e) => e.when);
    expect(stamps).toEqual([...new Set(stamps)].sort((a, b) => a - b));
  });

  it("give 0008 to a database that stopped at 0007 and skipped it", async () => {
    await runMigrations(testDb.migratorUrl, await published(7));
    await runMigrations(testDb.migratorUrl, await published(8));
    expect(await profiles()).toBe(0); // the bug
    await runMigrations(testDb.migratorUrl);
    expect(await profiles()).toBe(1);
    expect(await applied()).toBe((await readJournal(MIGRATIONS_DIR)).entries.length);
  });

  it("don't run 0008 again where the old stamp did apply it", async () => {
    await runMigrations(testDb.migratorUrl, await published(8));
    expect(await profiles()).toBe(1);
    await runMigrations(testDb.migratorUrl);
    await runMigrations(testDb.migratorUrl);
    expect(await applied()).toBe((await readJournal(MIGRATIONS_DIR)).entries.length);
  });
});
