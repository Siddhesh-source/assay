import { AppError, can, writeAudit, type Actor } from "@assay/auth";
import { trustPages, withTenant } from "@assay/db";
import { eq } from "drizzle-orm";
import { z } from "zod";

/** Nothing is public until `published`, and then only what is switched on. */
export const TrustSettings = z.object({
  published: z.boolean(),
  headline: z.string().trim().max(120),
  intro: z.string().trim().max(600),
  showControls: z.boolean(),
  showLastVerified: z.boolean(),
  showPolicies: z.boolean(),
  acceptRequests: z.boolean(),
});
export type TrustSettings = z.infer<typeof TrustSettings>;

const OFF: TrustSettings = { published: false, headline: "", intro: "", showControls: false, showLastVerified: false, showPolicies: false, acceptRequests: false };

export async function getTrustSettings(orgId: string): Promise<TrustSettings> {
  const [row] = await withTenant(orgId, (tx) => tx.select().from(trustPages).where(eq(trustPages.orgId, orgId)));
  return row ? TrustSettings.parse(row) : OFF;
}

export async function saveTrustSettings(args: { orgId: string; actor: Actor; settings: TrustSettings }): Promise<void> {
  const { orgId, actor, settings } = args;
  if (!can(actor.role, "org:update")) throw new AppError("forbidden", "Your role can't change the trust page.");
  await withTenant(orgId, async (tx) => {
    const values = { ...settings, updatedBy: actor.userId, updatedAt: new Date() };
    await tx.insert(trustPages).values({ orgId, ...values }).onConflictDoUpdate({ target: trustPages.orgId, set: values });
    const { headline: _headline, intro: _intro, ...switches } = settings;
    await writeAudit(tx, { orgId, actorUserId: actor.userId, action: "trust_page.updated", targetType: "org", targetId: orgId, details: switches });
  });
}
