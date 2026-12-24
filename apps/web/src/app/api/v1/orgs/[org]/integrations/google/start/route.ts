import { AppError } from "@assay/auth";
import { googleConsentUrl, signState } from "@assay/connectors";
import { defineRoute } from "../../../../../../../../lib/api/define-route";
import { ConnectFrom } from "../../../../../../../../lib/api/inputs";
import { env } from "../../../../../../../../lib/server/env";
import { GOOGLE_CONNECT_PURPOSE, googleWorkspaceClient } from "../../../../../../../../lib/server/google";

/** Sends a Workspace super admin to Google's consent screen, with state that brings them back here. */
export const GET = defineRoute({ input: ConnectFrom, roles: ["owner", "admin"] }, async ({ input, ctx }) => {
  const client = googleWorkspaceClient();
  if (!client) throw new AppError("not_found", "Google Workspace isn't set up on this server yet.");
  const state = signState(env().BETTER_AUTH_SECRET, { purpose: GOOGLE_CONNECT_PURPOSE, orgId: ctx.org.id, slug: ctx.org.slug, userId: ctx.user.id, from: input.from }, new Date());
  // A plain 302: defineRoute adds headers, and Response.redirect() headers are immutable.
  return new Response(null, { status: 302, headers: { location: googleConsentUrl(client, state) } });
});
