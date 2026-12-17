import { sql } from "drizzle-orm";
import { z } from "zod";
import { tenantPool } from "./tenant";

const SweepTarget = z.object({
  orgId: z.uuid(),
  integrationId: z.uuid(),
  kind: z.enum(["aws", "github", "google"]),
});
export type SweepTarget = z.infer<typeof SweepTarget>;

/**
 * Every active integration in every org, ids and kind only: the one cross-tenant read the worker
 * makes (decision 0006). It goes through the sweep_targets() definer function, never a raw select.
 */
export async function listSweepTargets(): Promise<SweepTarget[]> {
  const { rows } = await tenantPool().db.execute<{ org_id: string; integration_id: string; kind: string }>(
    sql`select org_id, integration_id, kind from sweep_targets()`,
  );
  return rows.map((r) => SweepTarget.parse({ orgId: r.org_id, integrationId: r.integration_id, kind: r.kind }));
}
