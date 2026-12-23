import { acceptPolicy } from "@assay/documents";
import { z } from "zod";
import { defineRoute } from "../../../../../../../../lib/api/define-route";

/** Anyone on staff accepts the approved version they just read. */
export const POST = defineRoute({ input: z.object({ version: z.number().int().min(1) }), roles: ["owner", "admin", "engineer"] }, async ({ input, params, ctx }) =>
  acceptPolicy({ orgId: ctx.org.id, policyKey: params.key ?? "", version: input.version, actor: { userId: ctx.user.id, role: ctx.role } }),
);
