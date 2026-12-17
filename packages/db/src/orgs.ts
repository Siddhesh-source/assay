import { asc } from "drizzle-orm";
import { orgs } from "./schema";
import { tenantPool } from "./tenant";

/** Every org id, for daily fan-outs. `orgs` has no org_id and no RLS; this reads ids only. */
export async function listOrgIds(): Promise<string[]> {
  const rows = await tenantPool().db.select({ id: orgs.id }).from(orgs).orderBy(asc(orgs.id));
  return rows.map((r) => r.id);
}
