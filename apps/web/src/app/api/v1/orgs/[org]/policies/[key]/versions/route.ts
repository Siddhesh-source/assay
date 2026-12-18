import { savePolicyVersion, SaveVersionInput } from "@assay/documents";
import { defineRoute } from "../../../../../../../../lib/api/define-route";

/** Save an edit as a new draft version. Fails with version_conflict if a newer version exists. */
export const POST = defineRoute({ input: SaveVersionInput, roles: ["owner", "admin"] }, async ({ input, params, ctx }) =>
  savePolicyVersion({ orgId: ctx.org.id, policyKey: params.key ?? "", actor: { userId: ctx.user.id, role: ctx.role }, input }),
);
