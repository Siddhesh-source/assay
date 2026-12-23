import { asc, eq } from "drizzle-orm";
import { orgs } from "./schema";
import { tenantPool } from "./tenant";

/** Every org id, for daily fan-outs. `orgs` has no org_id and no RLS; this reads ids only. */
export async function listOrgIds(): Promise<string[]> {
  const rows = await tenantPool().db.select({ id: orgs.id }).from(orgs).orderBy(asc(orgs.id));
  return rows.map((r) => r.id);
}

/** The org behind a public address. `orgs` has no RLS; everything else about the org still needs withTenant. */
export async function findOrgBySlug(slug: string): Promise<{ id: string; name: string; slug: string } | null> {
  const [org] = await tenantPool().db.select({ id: orgs.id, name: orgs.name, slug: orgs.slug }).from(orgs).where(eq(orgs.slug, slug));
  return org ?? null;
}
