import { AppError } from "@assay/auth";
import { signState } from "@assay/connectors";
import { defineRoute } from "../../../../../../../../lib/api/define-route";
import { ConnectFrom } from "../../../../../../../../lib/api/inputs";
import { env } from "../../../../../../../../lib/server/env";
import { GITHUB_INSTALL_PURPOSE, githubApp } from "../../../../../../../../lib/server/github";

/** Sends the user to install our GitHub App, with state that brings them back to this org. */
export const GET = defineRoute({ input: ConnectFrom, roles: ["owner", "admin"] }, async ({ input, ctx }) => {
  const app = githubApp();
  if (!app) throw new AppError("not_found", "GitHub isn't set up on this server yet.");
  const state = signState(env().BETTER_AUTH_SECRET, { purpose: GITHUB_INSTALL_PURPOSE, orgId: ctx.org.id, slug: ctx.org.slug, userId: ctx.user.id, from: input.from }, new Date());
  // A plain 302: defineRoute adds headers, and Response.redirect() headers are immutable.
  return new Response(null, { status: 302, headers: { location: `https://github.com/apps/${app.slug}/installations/new?state=${encodeURIComponent(state)}` } });
});
