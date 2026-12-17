import { listIntegrations } from "@assay/connectors";
import { z } from "zod";
import { defineRoute } from "../../../../../../lib/api/define-route";
import { stackLinkFor } from "../../../../../../lib/server/aws";

/** Connected systems with their status. Read-only, so every member and auditors too. */
export const GET = defineRoute(
  { input: z.object({}), roles: ["owner", "admin", "engineer", "auditor"] },
  async ({ ctx }) => {
    const integrations = await listIntegrations(ctx.org.id);
    return { integrations: integrations.map((i) => ({ ...i, stackLink: stackLinkFor(i) })) };
  },
);
