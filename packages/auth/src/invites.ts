import { invites, memberships, newId, orgs, users, withTenant, type Db } from "@assay/db";
import { and, desc, eq, gt, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { writeAudit } from "./audit";
import { AppError } from "./errors";
import { resolveAccessExpiry } from "./expiry";
import type { Actor } from "./members";
import { can, canAssignRole, type Role } from "./roles";
import { createInviteToken, hashInviteToken, tokenHashesMatch } from "./tokens";

export const INVITE_TTL_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

const emailSchema = z.email("Enter a valid email address.").transform((e) => e.trim().toLowerCase());

export type PendingInvite = { id: string; email: string; role: Role; accessExpiresAt: Date | null; expiresAt: Date; createdAt: Date };

/**
 * Returns the raw token exactly once, for the invite link. Only its hash is stored. `deliver` sends the
 * link before the invite is saved: if it throws, there is no invite, so nobody waits for an email that
 * never left.
 */
export async function createInvite(
  input: { actor: Actor; orgId: string; email: string; role: Role; accessExpiresAt?: Date | null; now?: Date; deliver?: (token: string, email: string) => Promise<void> },
): Promise<{ invite: PendingInvite; token: string }> {
  const now = input.now ?? new Date();
  if (!can(input.actor.role, "member:invite")) throw new AppError("forbidden", "You can't invite people here.");
  if (!canAssignRole(input.actor.role, input.role)) throw new AppError("forbidden", "Only owners can invite owners.");
  const parsed = emailSchema.safeParse(input.email.trim());
  if (!parsed.success) throw new AppError("invalid_input", "Enter a valid email address.");
  const email = parsed.data;
  const accessExpiresAt = resolveAccessExpiry(input.role, input.accessExpiresAt, now);

  const { token, hash } = createInviteToken();
  const invite = await withTenant(input.orgId, async (tx) => {
    const existing = await tx
      .select({ userId: users.id })
      .from(memberships)
      .innerJoin(users, eq(users.id, memberships.userId))
      .where(and(eq(memberships.orgId, input.orgId), eq(users.email, email)))
      .limit(1);
    if (existing.length > 0) throw new AppError("already_member", `${email} is already a member.`);
    const [row] = await tx
      .insert(invites)
      .values({
        id: newId(),
        orgId: input.orgId,
        email,
        role: input.role,
        accessExpiresAt,
        tokenHash: hash,
        expiresAt: new Date(now.getTime() + INVITE_TTL_DAYS * DAY_MS),
        invitedBy: input.actor.userId,
      })
      .returning();
    if (!row) throw new Error("invite insert returned no row");
    await writeAudit(tx, {
      orgId: input.orgId,
      actorUserId: input.actor.userId,
      action: "member.invited",
      targetType: "invite",
      targetId: row.id,
      details: { email, role: input.role },
    });
    await input.deliver?.(token, email);
    return row;
  });

  return {
    token,
    invite: {
      id: invite.id,
      email: invite.email,
      role: invite.role,
      accessExpiresAt: invite.accessExpiresAt,
      expiresAt: invite.expiresAt,
      createdAt: invite.createdAt,
    },
  };
}

export async function listPendingInvites(orgId: string, now: Date = new Date()): Promise<PendingInvite[]> {
  return withTenant(orgId, (tx) =>
    tx
      .select({
        id: invites.id,
        email: invites.email,
        role: invites.role,
        accessExpiresAt: invites.accessExpiresAt,
        expiresAt: invites.expiresAt,
        createdAt: invites.createdAt,
      })
      .from(invites)
      .where(and(eq(invites.orgId, orgId), isNull(invites.acceptedAt), gt(invites.expiresAt, now)))
      .orderBy(desc(invites.createdAt)),
  );
}

/** The invite's org, found through the invite_org_id() definer function: the one cross-tenant step. */
async function inviteOrgId(db: Db, hash: Buffer): Promise<string | null> {
  const { rows } = await db.execute<{ org_id: string | null }>(sql`select invite_org_id(${hash}) as org_id`);
  return rows[0]?.org_id ?? null;
}

export type InvitePreview =
  | { status: "invalid" }
  | { status: "valid" | "expired" | "used"; orgName: string; orgSlug: string; role: Role; email: string };

/** What the accept screen shows. Does not reveal anything for a token that matches no invite. */
export async function previewInvite(db: Db, token: string, now: Date = new Date()): Promise<InvitePreview> {
  const hash = hashInviteToken(token);
  const orgId = hash && (await inviteOrgId(db, hash));
  if (!hash || !orgId) return { status: "invalid" };
  const [row] = await withTenant(orgId, (tx) =>
    tx
      .select({ invite: invites, orgName: orgs.name, orgSlug: orgs.slug })
      .from(invites)
      .innerJoin(orgs, eq(orgs.id, invites.orgId))
      .where(eq(invites.tokenHash, hash))
      .limit(1),
  );
  if (!row || !tokenHashesMatch(row.invite.tokenHash, hash)) return { status: "invalid" };
  const base = { orgName: row.orgName, orgSlug: row.orgSlug, role: row.invite.role, email: row.invite.email };
  if (row.invite.acceptedAt) return { status: "used", ...base };
  if (row.invite.expiresAt.getTime() <= now.getTime()) return { status: "expired", ...base };
  return { status: "valid", ...base };
}

export async function acceptInvite(
  db: Db,
  input: { token: string; user: { id: string; email: string }; now?: Date },
): Promise<{ orgSlug: string; role: Role }> {
  const now = input.now ?? new Date();
  const hash = hashInviteToken(input.token);
  const orgId = hash && (await inviteOrgId(db, hash));
  if (!hash || !orgId) throw new AppError("invite_invalid", "This invite link is not valid.");

  return withTenant(orgId, async (tx) => {
    const [row] = await tx
      .select({ invite: invites, orgSlug: orgs.slug })
      .from(invites)
      .innerJoin(orgs, eq(orgs.id, invites.orgId))
      .where(eq(invites.tokenHash, hash))
      .for("update", { of: invites });
    if (!row || !tokenHashesMatch(row.invite.tokenHash, hash)) {
      throw new AppError("invite_invalid", "This invite link is not valid.");
    }
    const { invite } = row;
    if (invite.acceptedAt) throw new AppError("invite_used", "This invite has already been used. Ask for a new one.");
    if (invite.expiresAt.getTime() <= now.getTime()) {
      throw new AppError("invite_expired", "This invite has expired. Ask for a new one.");
    }
    if (invite.accessExpiresAt && invite.accessExpiresAt.getTime() <= now.getTime()) {
      throw new AppError("invite_expired", "The access window on this invite has already ended.");
    }
    if (invite.email !== input.user.email.toLowerCase()) {
      throw new AppError("invite_email_mismatch", `This invite is for ${invite.email}. Sign in with that address.`);
    }

    const inserted = await tx
      .insert(memberships)
      .values({ orgId: invite.orgId, userId: input.user.id, role: invite.role, accessExpiresAt: invite.accessExpiresAt })
      .onConflictDoNothing()
      .returning({ userId: memberships.userId });
    if (inserted.length === 0) throw new AppError("already_member", "You're already a member of this organisation.");

    await tx.update(invites).set({ acceptedAt: now }).where(eq(invites.id, invite.id));
    await writeAudit(tx, {
      orgId: invite.orgId,
      actorUserId: input.user.id,
      action: "invite.accepted",
      targetType: "invite",
      targetId: invite.id,
      details: { role: invite.role },
    });
    return { orgSlug: row.orgSlug, role: invite.role };
  });
}
