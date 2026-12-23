import { reviewAnswer, ReviewInput } from "@assay/documents";
import { defineRoute } from "../../../../../../../../../lib/api/define-route";

/** A person accepts or rewrites one answer. */
export const POST = defineRoute({ input: ReviewInput, roles: ["owner", "admin"] }, async ({ input, params, ctx }) =>
  reviewAnswer({ orgId: ctx.org.id, actor: { userId: ctx.user.id, role: ctx.role }, documentId: params.id ?? "", answerId: params.answerId ?? "", input }),
);
