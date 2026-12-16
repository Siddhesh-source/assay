import { createOrg } from "@assay/auth";
import { z } from "zod";
import { defineRoute } from "../../../../lib/api/define-route";
import { getDb } from "../../../../lib/server/db";

/** Create an org. The signed-in creator becomes its owner. */
export const POST = defineRoute(
  { input: z.object({ name: z.string().max(200), slug: z.string().max(100) }), roles: "signed-in" },
  async ({ input, ctx }) => {
    const org = await createOrg(getDb(), { userId: ctx.user.id, name: input.name, slug: input.slug });
    return Response.json({ org: { id: org.id, name: org.name, slug: org.slug } }, { status: 201 });
  },
);
