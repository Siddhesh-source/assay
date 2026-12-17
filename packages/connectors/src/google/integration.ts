import { AppError, can, writeAudit, type Actor } from "@assay/auth";
import { integrations, withTenant } from "@assay/db";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { emailHash } from "./snapshot";

/** integrations.config for Google Workspace. The refresh token is sealed in wrapped_secret, never here. */
export const GoogleConfig = z.object({
  customerId: z.string(),
  /** Salted hashes of departed people's addresses (GW-02). Absent: no list entered yet. */
  departed: z.array(z.string().regex(/^[0-9a-f]{64}$/)).optional(),
});
export type GoogleConfig = z.infer<typeof GoogleConfig>;

export const MAX_DEPARTED = 2000;

/**
 * Replaces the org's list of departed people for GW-02. Addresses are hashed before they reach the
 * database; the audit record holds only the count.
 */
export async function setDepartedPeople(input: { actor: Actor; orgId: string; integrationId: string; emails: string[] }): Promise<{ count: number }> {
  if (!can(input.actor.role, "integration:create")) throw new AppError("forbidden", "You can't change integrations here.");
  if (input.emails.length > MAX_DEPARTED) throw new AppError("invalid_input", `Enter at most ${MAX_DEPARTED} addresses.`);
  const departed = [...new Set(input.emails.map((e) => emailHash(input.orgId, e)))].sort();

  return withTenant(input.orgId, async (tx) => {
    const [row] = await tx
      .select()
      .from(integrations)
      .where(and(eq(integrations.id, input.integrationId), eq(integrations.kind, "google")));
    if (!row) throw new AppError("not_found", "That Google Workspace integration doesn't exist.");
    const config: GoogleConfig = { ...GoogleConfig.parse(row.config), departed };
    await tx.update(integrations).set({ config }).where(eq(integrations.id, row.id));
    await writeAudit(tx, {
      orgId: input.orgId,
      actorUserId: input.actor.userId,
      action: "integration.departed_updated",
      targetType: "integration",
      targetId: row.id,
      details: { kind: "google", count: departed.length },
    });
    return { count: departed.length };
  });
}
