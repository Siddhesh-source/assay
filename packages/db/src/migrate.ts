import { fileURLToPath } from "node:url";
import { sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { createDb, type Db } from "./client";

export const MIGRATIONS_DIR = fileURLToPath(new URL("../migrations", import.meta.url));

/**
 * 0008 was first published stamped earlier than 0007. The migrator applies only what is newer than the
 * last applied stamp, so a database already at 0007 skipped 0008 for good. The journal is corrected;
 * a database that did run 0008 under the old stamp gets its record corrected, so it isn't run twice.
 */
const RESTAMPED = { from: 1797533934969, to: 1797680000000 };

async function correctStamps(db: Db): Promise<void> {
  const { rows } = await db.execute<{ found: boolean }>(sql`select to_regclass('drizzle.__drizzle_migrations') is not null as found`);
  if (rows[0]?.found) await db.execute(sql`update drizzle.__drizzle_migrations set created_at = ${RESTAMPED.to} where created_at = ${RESTAMPED.from}`);
}

/** Applies every pending migration. Connect as migrator: it owns the tables; the app never does. */
export async function runMigrations(connectionString: string, folder = MIGRATIONS_DIR): Promise<void> {
  const { db, close } = createDb(connectionString, { max: 1 });
  try {
    await correctStamps(db);
    await migrate(db, { migrationsFolder: folder });
  } finally {
    await close();
  }
}
