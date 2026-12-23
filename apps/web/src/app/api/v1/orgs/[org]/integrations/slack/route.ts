import { ChannelInput, removeSlackChannel, saveSlackChannel } from "@assay/alerts";
import { AppError } from "@assay/auth";
import { z } from "zod";
import { defineRoute } from "../../../../../../../lib/api/define-route";
import { canSealSecrets, getKeyService } from "../../../../../../../lib/server/google";
import { getQueueClient } from "../../../../../../../lib/server/ops";

/** Save the org's Slack channel; the worker then sends a test message. */
export const PUT = defineRoute({ input: ChannelInput, roles: ["owner", "admin"] }, async ({ input, ctx }) => {
  if (!canSealSecrets()) throw new AppError("invalid_input", "Slack isn't set up on this Assay server yet.");
  await saveSlackChannel({ boss: await getQueueClient(), keys: getKeyService(), orgId: ctx.org.id, actor: { userId: ctx.user.id, role: ctx.role }, input });
  return { status: "pending" };
});

export const DELETE = defineRoute({ input: z.object({}), roles: ["owner", "admin"] }, async ({ ctx }) => removeSlackChannel({ orgId: ctx.org.id, actor: { userId: ctx.user.id, role: ctx.role } }));
