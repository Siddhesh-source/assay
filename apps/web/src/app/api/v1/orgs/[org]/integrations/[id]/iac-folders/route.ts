import { setIacFolders } from "@assay/connectors";
import { z } from "zod";
import { defineRoute } from "../../../../../../../../lib/api/define-route";

/** Replace the per-repository folders the remediation agent may change (validated in setIacFolders). */
export const PUT = defineRoute(
  { input: z.object({ folders: z.record(z.string(), z.array(z.string())) }), roles: ["owner", "admin"] },
  async ({ input, params, ctx }) =>
    setIacFolders({ actor: { userId: ctx.user.id, role: ctx.role }, orgId: ctx.org.id, integrationId: params.id ?? "", folders: input.folders }),
);
