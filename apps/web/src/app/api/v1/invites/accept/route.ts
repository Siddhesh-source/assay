import { acceptInvite } from "@assay/auth";
import { z } from "zod";
import { defineRoute } from "../../../../../lib/api/define-route";
import { getGlobalDb } from "../../../../../lib/server/auth";

export const POST = defineRoute(
  { input: z.object({ token: z.string().max(100) }), roles: "signed-in" },
  async ({ input, ctx }) => acceptInvite(getGlobalDb(), { token: input.token, user: { id: ctx.user.id, email: ctx.user.email } }),
);
