import { registerAwsIntegration } from "@assay/connectors";
import { z } from "zod";
import { defineRoute } from "../../../../../../../lib/api/define-route";
import { stackLinkFor } from "../../../../../../../lib/server/aws";

/** Register an AWS account: returns its external ID and the Launch stack link. Pending until verified. */
export const POST = defineRoute(
  { input: z.object({ accountId: z.string().max(20) }), roles: ["owner", "admin"] },
  async ({ input, ctx }) => {
    const integration = await registerAwsIntegration({
      actor: { userId: ctx.user.id, role: ctx.role },
      orgId: ctx.org.id,
      accountId: input.accountId,
    });
    return Response.json({ integration: { ...integration, stackLink: stackLinkFor(integration) } }, { status: 201 });
  },
);
