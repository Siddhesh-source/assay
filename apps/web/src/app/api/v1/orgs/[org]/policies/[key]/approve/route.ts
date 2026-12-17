import { approvePolicy } from "@assay/documents";
import { z } from "zod";
import { defineRoute } from "../../../../../../../../lib/api/define-route";

/** A person approves the latest draft. Refused while [OWNER TO CONFIRM] markers remain. */
export const POST = defineRoute({ input: z.object({ version: z.number().int().min(1) }), roles: ["owner", "admin"] }, async ({ input, params, ctx }) =>
  approvePolicy({ orgId: ctx.org.id, policyKey: params.key ?? "", version: input.version, actor: { userId: ctx.user.id, role: ctx.role } }),
);
