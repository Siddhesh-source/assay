import { createInvite, INVITE_TTL_DAYS, listPendingInvites } from "@assay/auth";
import { z } from "zod";
import { defineRoute } from "../../../../../../lib/api/define-route";
import { isoDateInput, roleInput } from "../../../../../../lib/api/inputs";
import { getDb } from "../../../../../../lib/server/db";
import { getEmailTransport } from "../../../../../../lib/server/email";
import { env } from "../../../../../../lib/server/env";

export const GET = defineRoute(
  { input: z.object({}), roles: ["owner", "admin"] },
  async ({ ctx }) => ({ invites: await listPendingInvites(getDb(), ctx.org.id) }),
);

/** Invite by email. The link (raw token) goes only into the email. */
export const POST = defineRoute(
  {
    input: z.object({ email: z.string().max(320), role: roleInput, accessExpiresAt: isoDateInput }),
    roles: ["owner", "admin"],
  },
  async ({ input, ctx }) => {
    const { invite, token } = await createInvite(getDb(), {
      actor: { userId: ctx.user.id, role: ctx.role },
      orgId: ctx.org.id,
      email: input.email,
      role: input.role,
      accessExpiresAt: input.accessExpiresAt ?? null,
    });
    const link = new URL(`/invite/${token}`, env().BETTER_AUTH_URL).toString();
    await getEmailTransport().send({
      to: invite.email,
      subject: `${ctx.user.name} invited you to ${ctx.org.name} on Assay`,
      text: `${ctx.user.name} invited you to join ${ctx.org.name} on Assay as ${invite.role}.\n\nAccept: ${link}\n\nThe link expires in ${INVITE_TTL_DAYS} days.`,
      link,
    });
    return Response.json({ invite }, { status: 201 });
  },
);
