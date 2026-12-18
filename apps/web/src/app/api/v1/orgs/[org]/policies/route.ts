import { listPolicies } from "@assay/views";
import { z } from "zod";
import { defineRoute } from "../../../../../../lib/api/define-route";

/** The 12 standard policies and where each stands. Auditors see only what has been approved. */
export const GET = defineRoute({ input: z.object({}), roles: ["owner", "admin", "engineer", "auditor"] }, async ({ ctx }) => {
  const policies = await listPolicies(ctx.org.id);
  return { policies: ctx.role === "auditor" ? policies.filter((p) => p.approvedVersion !== null) : policies };
});
