import { ProfileInput, updateProfile } from "@assay/documents";
import { getProfile } from "@assay/views";
import { z } from "zod";
import { defineRoute } from "../../../../../../lib/api/define-route";

/** The company profile the policy agent cites (headcount, stack), with a stack suggested from integrations. */
export const GET = defineRoute({ input: z.object({}), roles: ["owner", "admin", "engineer"] }, async ({ ctx }) => getProfile(ctx.org.id));

export const PUT = defineRoute({ input: ProfileInput, roles: ["owner", "admin"] }, async ({ input, ctx }) => {
  await updateProfile({ orgId: ctx.org.id, actor: { userId: ctx.user.id, role: ctx.role }, profile: input });
  return getProfile(ctx.org.id);
});
