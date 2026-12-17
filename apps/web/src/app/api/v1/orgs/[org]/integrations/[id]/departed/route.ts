import { MAX_DEPARTED, setDepartedPeople } from "@assay/connectors";
import { z } from "zod";
import { defineRoute } from "../../../../../../../../lib/api/define-route";

/** Replace the list of people who have left, for GW-02. Addresses are hashed before storage. */
export const PUT = defineRoute(
  { input: z.object({ emails: z.array(z.email()).max(MAX_DEPARTED) }), roles: ["owner", "admin"] },
  async ({ input, params, ctx }) =>
    setDepartedPeople({ actor: { userId: ctx.user.id, role: ctx.role }, orgId: ctx.org.id, integrationId: params.id ?? "", emails: input.emails }),
);
