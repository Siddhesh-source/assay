import { AppError } from "@assay/auth";
import { approveFix } from "@assay/remediation";
import { z } from "zod";
import { defineRoute } from "../../../../../../../../lib/api/define-route";
import { getQueueClient } from "../../../../../../../../lib/server/ops";

/** "Approve": the one step that lets Assay open a pull request in a customer repository. */
export const POST = defineRoute({ input: z.object({}), roles: ["owner", "admin", "engineer"] }, async ({ params, ctx }) => {
  const id = z.uuid().safeParse(params.id);
  if (!id.success) throw new AppError("not_found", "That fix doesn't exist in this organisation.");
  return approveFix({ boss: await getQueueClient(), orgId: ctx.org.id, remediationId: id.data, actor: { userId: ctx.user.id, role: ctx.role } });
});
