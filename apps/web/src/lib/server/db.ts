import { createDb, type Db, type DbHandle } from "@assay/db";
import { env } from "./env";

const store = globalThis as { __assayDb?: DbHandle };

/** One pool per server process (survives dev hot reloads). */
export function getDb(): Db {
  store.__assayDb ??= createDb(env().DATABASE_URL);
  return store.__assayDb.db;
}
