import { sql } from "drizzle-orm";
import { createDb, type DbHandle, type Tx } from "./client";

const store = globalThis as { __assayTenantDb?: DbHandle };

/** The process pool, as app_user (DATABASE_URL). Created on first use. Package-internal. */
export function tenantPool(): DbHandle {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  store.__assayTenantDb ??= createDb(url);
  return store.__assayTenantDb;
}

/** The only way app code reaches tenant data: one transaction, scoped to one org by RLS. */
export async function withTenant<T>(orgId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return tenantPool().db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.org_id', ${orgId}, true)`);
    return fn(tx);
  });
}

/** Ends the pool (tests, graceful shutdown). */
export async function closeTenantPool(): Promise<void> {
  await store.__assayTenantDb?.close();
  store.__assayTenantDb = undefined;
}
