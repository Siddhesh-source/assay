import { AppError, createInvite, EmailError, INVITE_TTL_DAYS, listPendingInvites } from "@assay/auth";
import { z } from "zod";
import { defineRoute } from "../../../../../../lib/api/define-route";
import { isoDateInput, roleInput } from "../../../../../../lib/api/inputs";
import { getEmailTransport } from "../../../../../../lib/server/email";
import { env } from "../../../../../../lib/server/env";

export const GET = defineRoute(
  { input: z.object({}), roles: ["owner", "admin"] },
  async ({ ctx }) => ({ invites: await listPendingInvites(ctx.org.id) }),
);

const NOT_SENT: Record<EmailError["reason"], string> = {
  sender: "This Assay server can't email other people yet: its email account or sending address isn't accepted. Nobody was invited. Whoever runs the server can fix this (docs/setup/email.md).",
  recipient: "That address was refused by the mail service. Nobody was invited. Check it and try again.",
  unavailable: "The invite email didn't go out, so nobody was invited. Try again in a minute.",
};

/** Invite by email. The link (raw token) goes only into the email; no email, no invite. */
export const POST = defineRoute(
  {
    input: z.object({ email: z.string().max(320), role: roleInput, accessExpiresAt: isoDateInput }),
    roles: ["owner", "admin"],
    recentAuth: true,
  },
  async ({ input, ctx }) => {
    const { invite } = await createInvite({
      actor: { userId: ctx.user.id, role: ctx.role },
      orgId: ctx.org.id,
      email: input.email,
      role: input.role,
      accessExpiresAt: input.accessExpiresAt ?? null,
      deliver: async (token, email) => {
        const link = new URL(`/invite/${token}`, env().BETTER_AUTH_URL).toString();
        await getEmailTransport().send({
          to: email,
          subject: `${ctx.user.name} invited you to ${ctx.org.name} on Assay`,
          text: `${ctx.user.name} invited you to join ${ctx.org.name} on Assay as ${input.role}.\n\nAccept: ${link}\n\nThe link expires in ${INVITE_TTL_DAYS} days.`,
          link,
        });
      },
    }).catch((error: unknown) => {
      if (!(error instanceof EmailError)) throw error;
      console.error(error.message);
      throw new AppError("email_not_sent", NOT_SENT[error.reason]);
    });
    return Response.json({ invite }, { status: 201 });
  },
);
