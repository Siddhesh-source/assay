import { verifyAwsIntegration } from "@assay/connectors";
import { z } from "zod";
import { defineRoute } from "../../../../../../../../lib/api/define-route";
import { getAwsSts, stackLinkFor } from "../../../../../../../../lib/server/aws";
import { startFirstScan } from "../../../../../../../../lib/server/first-scan";

/** Test the connection now (synchronous, 10 s timeout). A failed check is a 200 with the reason; a good one starts a scan. */
export const POST = defineRoute(
  { input: z.object({}), roles: ["owner", "admin"] },
  async ({ params, ctx }) => {
    const integration = await verifyAwsIntegration(
      { actor: { userId: ctx.user.id, role: ctx.role }, orgId: ctx.org.id, integrationId: params.id ?? "" },
      getAwsSts(),
    );
    if (integration.status === "active") await startFirstScan({ orgId: ctx.org.id, integrationId: integration.id, user: ctx.user, role: ctx.role });
    return { integration: { ...integration, stackLink: stackLinkFor(integration) } };
  },
);
