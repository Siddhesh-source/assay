import { resumeQuestionnaire } from "@assay/documents";
import { z } from "zod";
import { defineRoute } from "../../../../../../../../lib/api/define-route";
import { getQueueClient } from "../../../../../../../../lib/server/ops";

/** Pick a failed run up where it stopped. */
export const POST = defineRoute({ input: z.object({}), roles: ["owner", "admin"] }, async ({ params, ctx }) =>
  resumeQuestionnaire({ boss: await getQueueClient(), orgId: ctx.org.id, actor: { userId: ctx.user.id, role: ctx.role }, documentId: params.id ?? "" }),
);
