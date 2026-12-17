import { AppError, can, writeAudit, type Actor } from "@assay/auth";
import { findIntegrationsByRef, integrations, newId, withTenant } from "@assay/db";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import type { Fetch } from "../github/client";
import { sealSecret, type KeyService } from "../secrets";
import { exchangeGoogleCode, type GoogleClient } from "./oauth";
import { emailHash, googleCustomerId } from "./snapshot";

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

/**
 * The consent callback: exchange the code, find the Workspace customer, and store the refresh token
 * sealed under this org and integration. A Workspace belongs to at most one Assay org; connecting
 * again replaces the token and keeps the departed list.
 */
export async function completeGoogleConnect(input: {
  fetch: Fetch;
  client: GoogleClient;
  keys: KeyService;
  code: string;
  actor: Actor;
  orgId: string;
}): Promise<{ integrationId: string; customerId: string }> {
  if (!can(input.actor.role, "integration:create")) throw new AppError("forbidden", "You can't connect integrations here.");
  const tokens = await exchangeGoogleCode(input.fetch, input.client, input.code);
  const customerId = await googleCustomerId(input.fetch, tokens.accessToken);
  const elsewhere = (await findIntegrationsByRef("google", customerId)).filter((m) => m.orgId !== input.orgId);
  if (elsewhere.length > 0) throw new AppError("integration_claimed", "This Google Workspace is already connected to another Assay organisation.");

  return withTenant(input.orgId, async (tx) => {
    const [existing] = await tx
      .select()
      .from(integrations)
      .where(and(eq(integrations.kind, "google"), eq(integrations.externalRef, customerId)));
    const integrationId = existing?.id ?? newId();
    const wrappedSecret = await sealSecret(input.keys, tokens.refreshToken, { orgId: input.orgId, integrationId });
    const previous = existing ? GoogleConfig.safeParse(existing.config) : null;
    const config: GoogleConfig = { customerId, ...(previous?.success && previous.data.departed ? { departed: previous.data.departed } : {}) };
    if (existing) {
      await tx.update(integrations).set({ status: "active", config, wrappedSecret }).where(eq(integrations.id, integrationId));
    } else {
      await tx.insert(integrations).values({ id: integrationId, orgId: input.orgId, kind: "google", externalRef: customerId, status: "active", config, wrappedSecret });
    }
    await writeAudit(tx, {
      orgId: input.orgId,
      actorUserId: input.actor.userId,
      action: "integration.registered",
      targetType: "integration",
      targetId: integrationId,
      details: { kind: "google", customerId },
    });
    return { integrationId, customerId };
  });
}
