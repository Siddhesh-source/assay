import { memberships, users, withTenant, type Tx } from "@assay/db";
import { and, asc, eq } from "drizzle-orm";
import { writeAudit } from "./audit";
import { AppError } from "./errors";
import { resolveAccessExpiry } from "./expiry";
import { can, canAssignRole, canManageMember, ROLES, type Role } from "./roles";

export type Actor = { userId: string; role: Role };

export type Member = {
  userId: string;
  name: string;
  email: string;
  avatarUrl: string | null;
  role: Role;
  accessExpiresAt: Date | null;
  joinedAt: Date;
};

export async function listMembers(orgId: string): Promise<Member[]> {
  const rows = await withTenant(orgId, (tx) =>
    tx
      .select({
        userId: users.id,
        name: users.name,
        email: users.email,
        avatarUrl: users.avatarUrl,
        role: memberships.role,
        accessExpiresAt: memberships.accessExpiresAt,
        joinedAt: memberships.createdAt,
      })
      .from(memberships)
      .innerJoin(users, eq(users.id, memberships.userId))
      .where(eq(memberships.orgId, orgId))
      .orderBy(asc(users.name)),
  );
  const rank = (r: Role) => ROLES.indexOf(r);
  return rows.sort((a, b) => rank(a.role) - rank(b.role));
}

/** Locks the org's owner rows so concurrent demotions cannot both pass the check. */
async function lockOwners(tx: Tx, orgId: string): Promise<string[]> {
  const owners = await tx
    .select({ userId: memberships.userId })
    .from(memberships)
    .where(and(eq(memberships.orgId, orgId), eq(memberships.role, "owner")))
    .for("update");
  return owners.map((o) => o.userId);
}

async function lockTarget(tx: Tx, orgId: string, userId: string) {
  const [target] = await tx
    .select()
    .from(memberships)
    .where(and(eq(memberships.orgId, orgId), eq(memberships.userId, userId)))
    .for("update");
  if (!target) throw new AppError("not_found", "That person is not a member of this organisation.");
  return target;
}

const LAST_OWNER = "Every organisation needs an owner. Make someone else an owner first.";

export async function changeRole(
  input: { actor: Actor; orgId: string; userId: string; role: Role; accessExpiresAt?: Date | null; now?: Date },
): Promise<void> {
  const now = input.now ?? new Date();
  if (!can(input.actor.role, "member:change-role")) throw new AppError("forbidden", "You can't change roles here.");
  const accessExpiresAt = resolveAccessExpiry(input.role, input.accessExpiresAt, now);

  await withTenant(input.orgId, async (tx) => {
    const owners = await lockOwners(tx, input.orgId);
    const target = await lockTarget(tx, input.orgId, input.userId);
    if (!canManageMember(input.actor.role, target.role) || !canAssignRole(input.actor.role, input.role)) {
      throw new AppError("forbidden", "Only owners can change an owner's role or make someone an owner.");
    }
    if (target.role === "owner" && input.role !== "owner" && owners.length <= 1) {
      throw new AppError("last_owner", LAST_OWNER);
    }
    await tx
      .update(memberships)
      .set({ role: input.role, accessExpiresAt })
      .where(and(eq(memberships.orgId, input.orgId), eq(memberships.userId, input.userId)));
    await writeAudit(tx, {
      orgId: input.orgId,
      actorUserId: input.actor.userId,
      action: "member.role_changed",
      targetType: "user",
      targetId: input.userId,
      details: { from: target.role, to: input.role, accessExpiresAt: accessExpiresAt?.toISOString() ?? null },
    });
  });
}

export async function removeMember(input: { actor: Actor; orgId: string; userId: string }): Promise<void> {
  if (!can(input.actor.role, "member:remove")) throw new AppError("forbidden", "You can't remove members here.");

  await withTenant(input.orgId, async (tx) => {
    const owners = await lockOwners(tx, input.orgId);
    const target = await lockTarget(tx, input.orgId, input.userId);
    if (!canManageMember(input.actor.role, target.role)) {
      throw new AppError("forbidden", "Only owners can remove an owner.");
    }
    if (target.role === "owner" && owners.length <= 1) throw new AppError("last_owner", LAST_OWNER);
    await tx
      .delete(memberships)
      .where(and(eq(memberships.orgId, input.orgId), eq(memberships.userId, input.userId)));
    await writeAudit(tx, {
      orgId: input.orgId,
      actorUserId: input.actor.userId,
      action: "member.removed",
      targetType: "user",
      targetId: input.userId,
      details: { role: target.role },
    });
  });
}
