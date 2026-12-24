import { saveTrustSettings, TrustSettings } from "@assay/trust";
import { defineRoute } from "../../../../../../lib/api/define-route";
import { forgetPublicTrust } from "../../../../../../lib/server/public-trust";

/** Save the trust page. The cached public data is dropped, so a change (or unpublishing) shows at once. */
export const PUT = defineRoute({ input: TrustSettings, roles: ["owner", "admin"] }, async ({ input, ctx }) => {
  await saveTrustSettings({ orgId: ctx.org.id, actor: { userId: ctx.user.id, role: ctx.role }, settings: input });
  forgetPublicTrust(ctx.org.slug);
  return input;
});
