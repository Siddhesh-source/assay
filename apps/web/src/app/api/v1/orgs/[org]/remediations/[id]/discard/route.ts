import { AppError } from "@assay/auth";
import { discardFix } from "@assay/remediation";
import { z } from "zod";
import { defineRoute } from "../../../../../../../../lib/api/define-route";

/** "Discard": drops a drafted fix; the finding goes back to open. */
export const POST = defineRoute({ input: z.object({}), roles: ["owner", "admin", "engineer"] }, async ({ params, ctx }) => {
  const id = z.uuid().safeParse(params.id);
  if (!id.success) throw new AppError("not_found", "That fix doesn't exist in this organisation.");
  return discardFix({ orgId: ctx.org.id, remediationId: id.data, actor: { userId: ctx.user.id, role: ctx.role } });
});
