import { AppError } from "@assay/auth";
import { completeGitHubInstall, readState } from "@assay/connectors";
import { z } from "zod";
import { defineRoute } from "../../../../../../lib/api/define-route";
import { env } from "../../../../../../lib/server/env";
import { GITHUB_INSTALL_PURPOSE, githubApp } from "../../../../../../lib/server/github";
import { startFirstScan } from "../../../../../../lib/server/first-scan";
import { resolveOrgContext } from "../../../../../../lib/server/session";

const Input = z.object({
  state: z.string().max(2000),
  code: z.string().max(200).optional(),
  installation_id: z.coerce.number().int().positive().optional(),
  setup_action: z.string().max(40).optional(),
});

/**
 * GitHub's redirect after install. The signed state names the org and user that started it, and
 * both must match this session; the user's own GitHub token must list the installation.
 */
export const GET = defineRoute({ input: Input, roles: "signed-in" }, async ({ input, request, ctx }) => {
  const app = githubApp();
  const state = readState(env().BETTER_AUTH_SECRET, GITHUB_INSTALL_PURPOSE, input.state, new Date());
  if (!app || !state || state.userId !== ctx.user.id) throw new AppError("forbidden", "This GitHub link has expired or wasn't started by you. Start again from Integrations.");
  const lookup = await resolveOrgContext(request.headers, state.slug);
  if (lookup.status !== "ok" || lookup.ctx.org.id !== state.orgId) throw new AppError("not_found", "Not found.");

  const back = (query: string) => new Response(null, { status: 302, headers: { location: `/${state.slug}/${state.from === "setup" ? "setup" : "settings/integrations"}?${query}` } });
  // An org member without admin rights on GitHub can only request the install; an owner approves it there.
  if (input.setup_action === "request" || !input.installation_id || !input.code) return back("github=requested");
  try {
    const { integrationId } = await completeGitHubInstall({
      fetch,
      app,
      code: input.code,
      installationId: input.installation_id,
      actor: { userId: ctx.user.id, role: lookup.ctx.role },
      orgId: state.orgId,
    });
    await startFirstScan({ orgId: state.orgId, integrationId, user: ctx.user, role: lookup.ctx.role });
    return back("github=connected");
  } catch (error) {
    if (error instanceof AppError) return back(`github=error&code=${error.code}`);
    throw error;
  }
});
