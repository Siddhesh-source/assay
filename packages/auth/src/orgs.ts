import { memberships, newId, orgs, withTenant, type Db } from "@assay/db";
import { eq, sql } from "drizzle-orm";
import { writeAudit } from "./audit";
import { AppError } from "./errors";
import { isMembershipActive, type Role } from "./roles";
import { orgNameSchema, RESERVED_SLUGS, slugSchema } from "./slug";

export type Org = { id: string; name: string; slug: string; createdAt: Date };
export type OrgAccess = { org: Org; role: Role; accessExpiresAt: Date | null };

const UNIQUE_VIOLATION = "23505";

function isUniqueViolation(error: unknown): boolean {
  for (let e: unknown = error; e && typeof e === "object"; e = (e as { cause?: unknown }).cause) {
    if ((e as { code?: unknown }).code === UNIQUE_VIOLATION) return true;
  }
  return false;
}

/** Creates the org and makes the creator its owner, in one transaction. */
export async function createOrg(input: { userId: string; name: string; slug: string }): Promise<Org> {
  const name = orgNameSchema.parse(input.name);
  const parsedSlug = slugSchema.safeParse(input.slug);
  if (!parsedSlug.success) {
    throw new AppError("invalid_input", parsedSlug.error.issues[0]?.message ?? "That address is not valid.");
  }
  const slug = parsedSlug.data;

  try {
    const id = newId();
    return await withTenant(id, async (tx) => {
      const [org] = await tx.insert(orgs).values({ id, name, slug }).returning();
      if (!org) throw new Error("org insert returned no row");
      await tx.insert(memberships).values({ orgId: org.id, userId: input.userId, role: "owner" });
      await writeAudit(tx, {
        orgId: org.id,
        actorUserId: input.userId,
        action: "org.created",
        targetType: "org",
        targetId: org.id,
        details: { name, slug },
      });
      return org;
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw new AppError("slug_taken", "That address is taken. Try another.");
    throw error;
  }
}

export type SlugAvailability = { slug: string; available: boolean; reason?: "invalid" | "reserved" | "taken"; message?: string };

export async function checkSlugAvailability(db: Db, slug: string): Promise<SlugAvailability> {
  if (RESERVED_SLUGS.has(slug)) return { slug, available: false, reason: "reserved", message: "That address is reserved." };
  const parsed = slugSchema.safeParse(slug);
  if (!parsed.success) return { slug, available: false, reason: "invalid", message: parsed.error.issues[0]?.message };
  const existing = await db.select({ id: orgs.id }).from(orgs).where(eq(orgs.slug, slug)).limit(1);
  return existing.length > 0
    ? { slug, available: false, reason: "taken", message: "That address is taken." }
    : { slug, available: true };
}

/**
 * The caller's access to the org with this slug, or null when they are not an
 * active member. Callers turn null into a 404 so slugs never leak.
 */
export async function getOrgAccess(db: Db, input: { userId: string; slug: string; now?: Date }): Promise<OrgAccess | null> {
  const [org] = await db.select().from(orgs).where(eq(orgs.slug, input.slug)).limit(1);
  if (!org) return null;
  const [membership] = await withTenant(org.id, (tx) =>
    tx
      .select({ role: memberships.role, accessExpiresAt: memberships.accessExpiresAt })
      .from(memberships)
      .where(eq(memberships.userId, input.userId)),
  );
  if (!membership || !isMembershipActive(membership, input.now)) return null;
  return { org, ...membership };
}

/** Orgs the user can open, oldest first. Crosses tenants through the user_orgs() definer function. */
export async function listUserOrgs(db: Db, userId: string, now: Date = new Date()): Promise<OrgAccess[]> {
  const { rows } = await db.execute<{
    id: string;
    name: string;
    slug: string;
    created_at: Date;
    role: Role;
    access_expires_at: Date | null;
  }>(sql`select o.id, o.name, o.slug, o.created_at, u.role, u.access_expires_at
         from user_orgs(${userId}) u join orgs o on o.id = u.org_id order by o.created_at`);
  return rows
    .map((r) => ({
      org: { id: r.id, name: r.name, slug: r.slug, createdAt: r.created_at },
      role: r.role,
      accessExpiresAt: r.access_expires_at,
    }))
    .filter((r) => isMembershipActive(r, now));
}
