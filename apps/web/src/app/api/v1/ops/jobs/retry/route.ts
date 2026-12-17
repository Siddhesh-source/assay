import { AppError } from "@assay/auth";
import { z } from "zod";
import { defineRoute } from "../../../../../../lib/api/define-route";
import { isStaff, queueInput, retryDeadJob } from "../../../../../../lib/server/ops";

/** Staff only; everyone else gets the same 404 as a missing route. */
export const POST = defineRoute(
  { input: z.object({ queue: queueInput, id: z.uuid() }), roles: "signed-in" },
  async ({ input, ctx }) => {
    if (!isStaff(ctx.user.email)) throw new AppError("not_found", "Not found.");
    return retryDeadJob(input.queue, input.id);
  },
);
