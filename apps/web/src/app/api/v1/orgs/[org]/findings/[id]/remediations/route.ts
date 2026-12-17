import { AppError } from "@assay/auth";
import { requestFix } from "@assay/remediation";
import { z } from "zod";
import { defineRoute } from "../../../../../../../../lib/api/define-route";
import { getQueueClient } from "../../../../../../../../lib/server/ops";

/** "Draft fix": records a fix request and queues the remediation agent. Idempotent while one is open. */
export const POST = defineRoute({ input: z.object({}), roles: ["owner", "admin", "engineer"] }, async ({ params, ctx }) => {
  const findingId = z.uuid().safeParse(params.id);
  if (!findingId.success) throw new AppError("not_found", "That finding doesn't exist in this organisation.");
  return requestFix({ boss: await getQueueClient(), orgId: ctx.org.id, findingId: findingId.data, actor: { userId: ctx.user.id, role: ctx.role } });
});
