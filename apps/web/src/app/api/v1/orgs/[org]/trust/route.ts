import { saveTrustSettings, TrustSettings } from "@assay/trust";
import { revalidatePath } from "next/cache";
import { defineRoute } from "../../../../../../lib/api/define-route";

/** Save the trust page. The cached public page is dropped, so a change (or unpublishing) shows at once. */
export const PUT = defineRoute({ input: TrustSettings, roles: ["owner", "admin"] }, async ({ input, ctx }) => {
  await saveTrustSettings({ orgId: ctx.org.id, actor: { userId: ctx.user.id, role: ctx.role }, settings: input });
  revalidatePath(`/trust/${ctx.org.slug}`);
  return input;
});
