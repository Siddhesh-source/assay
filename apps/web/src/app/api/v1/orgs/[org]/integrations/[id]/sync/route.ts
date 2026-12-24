import { requestScan } from "@assay/connectors";
import { z } from "zod";
import { defineRoute } from "../../../../../../../../lib/api/define-route";
import { getQueueClient } from "../../../../../../../../lib/server/ops";

/** Run a scan and its tests now (TDD "API design"): at most one per system every two minutes. */
export const POST = defineRoute({ input: z.object({}), roles: ["owner", "admin", "engineer"] }, async ({ params, ctx }) =>
  requestScan({ boss: await getQueueClient(), actor: { userId: ctx.user.id, role: ctx.role }, orgId: ctx.org.id, integrationId: params.id ?? "" }),
);
