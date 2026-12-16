import { can, listMembers, listPendingInvites } from "@assay/auth";
import type { Metadata } from "next";
import { MembersView } from "../../../../components/org/members-view";
import { getDb } from "../../../../lib/server/db";
import { getSessionContext } from "../../../../lib/server/session";

export const metadata: Metadata = { title: "Members" };

type Props = { params: Promise<{ org: string }> };

export default async function MembersPage({ params }: Props) {
  const { org: slug } = await params;
  const ctx = await getSessionContext(slug, `/${slug}/settings/members`);
  const canManage = can(ctx.role, "member:change-role");
  const [members, invites] = await Promise.all([
    listMembers(getDb(), ctx.org.id),
    canManage ? listPendingInvites(getDb(), ctx.org.id) : Promise.resolve([]),
  ]);

  return (
    <MembersView
      orgSlug={ctx.org.slug}
      orgName={ctx.org.name}
      viewer={{ userId: ctx.user.id, role: ctx.role, canManage }}
      members={members.map((m) => ({ ...m, accessExpiresAt: m.accessExpiresAt?.toISOString() ?? null }))}
      invites={invites.map((i) => ({
        id: i.id,
        email: i.email,
        role: i.role,
        expiresAt: i.expiresAt.toISOString(),
        accessExpiresAt: i.accessExpiresAt?.toISOString() ?? null,
      }))}
    />
  );
}
