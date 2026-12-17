import { verifyAwsIntegration } from "@assay/connectors";
import { z } from "zod";
import { defineRoute } from "../../../../../../../../lib/api/define-route";
import { getAwsSts, stackLinkFor } from "../../../../../../../../lib/server/aws";

/** Test the connection now (synchronous, 10 s timeout). A failed check is a 200 with the reason. */
export const POST = defineRoute(
  { input: z.object({}), roles: ["owner", "admin"] },
  async ({ params, ctx }) => {
    const integration = await verifyAwsIntegration(
      { actor: { userId: ctx.user.id, role: ctx.role }, orgId: ctx.org.id, integrationId: params.id ?? "" },
      getAwsSts(),
    );
    return { integration: { ...integration, stackLink: stackLinkFor(integration) } };
  },
);
