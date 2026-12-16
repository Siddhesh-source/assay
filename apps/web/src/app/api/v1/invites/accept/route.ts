import { acceptInvite } from "@assay/auth";
import { z } from "zod";
import { defineRoute } from "../../../../../lib/api/define-route";
import { getDb } from "../../../../../lib/server/db";

export const POST = defineRoute(
  { input: z.object({ token: z.string().max(100) }), roles: "signed-in" },
  async ({ input, ctx }) => acceptInvite(getDb(), { token: input.token, user: { id: ctx.user.id, email: ctx.user.email } }),
);
