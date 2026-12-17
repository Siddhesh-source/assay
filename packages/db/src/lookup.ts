import { sql } from "drizzle-orm";
import { z } from "zod";
import { tenantPool } from "./tenant";

const Match = z.object({ orgId: z.uuid(), integrationId: z.uuid(), status: z.enum(["pending", "active", "error", "revoked"]) });
export type IntegrationMatch = z.infer<typeof Match>;

/**
 * Which org holds a provider's id (e.g. a GitHub installation id): for webhooks and for refusing to
 * link one installation to two orgs. Goes through the integration_by_ref() definer function.
 */
export async function findIntegrationsByRef(kind: "aws" | "github" | "google", ref: string): Promise<IntegrationMatch[]> {
  const { rows } = await tenantPool().db.execute<{ org_id: string; integration_id: string; status: string }>(
    sql`select org_id, integration_id, status from integration_by_ref(${kind}, ${ref})`,
  );
  return rows.map((r) => Match.parse({ orgId: r.org_id, integrationId: r.integration_id, status: r.status }));
}
