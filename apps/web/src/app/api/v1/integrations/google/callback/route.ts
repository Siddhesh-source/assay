import { AppError } from "@assay/auth";
import { completeGoogleConnect, readState } from "@assay/connectors";
import { z } from "zod";
import { defineRoute } from "../../../../../../lib/api/define-route";
import { env } from "../../../../../../lib/server/env";
import { getKeyService, GOOGLE_CONNECT_PURPOSE, googleWorkspaceClient } from "../../../../../../lib/server/google";
import { startFirstScan } from "../../../../../../lib/server/first-scan";
import { resolveOrgContext } from "../../../../../../lib/server/session";

const Input = z.object({ state: z.string().max(2000), code: z.string().max(1000).optional(), error: z.string().max(100).optional(), scope: z.string().max(2000).optional() });

/** Google's consent redirect. The signed state must match this session's user, org and role. */
export const GET = defineRoute({ input: Input, roles: "signed-in" }, async ({ input, request, ctx }) => {
  const client = googleWorkspaceClient();
  const state = readState(env().BETTER_AUTH_SECRET, GOOGLE_CONNECT_PURPOSE, input.state, new Date());
  if (!client || !state || state.userId !== ctx.user.id) throw new AppError("forbidden", "This Google link has expired or wasn't started by you. Start again from Integrations.");
  const lookup = await resolveOrgContext(request.headers, state.slug);
  if (lookup.status !== "ok" || lookup.ctx.org.id !== state.orgId) throw new AppError("not_found", "Not found.");

  const back = (query: string) => new Response(null, { status: 302, headers: { location: `/${state.slug}/${state.from === "setup" ? "setup" : "settings/integrations"}?${query}` } });
  if (input.error || !input.code) return back("google=error&code=declined");
  try {
    const { integrationId } = await completeGoogleConnect({ fetch, client, keys: getKeyService(), code: input.code, actor: { userId: ctx.user.id, role: lookup.ctx.role }, orgId: state.orgId });
    await startFirstScan({ orgId: state.orgId, integrationId, user: ctx.user, role: lookup.ctx.role });
    return back("google=connected");
  } catch (error) {
    if (error instanceof AppError) return back(`google=error&code=${error.code}`);
    throw error;
  }
});
