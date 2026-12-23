import { createQuestionnaire, NewQuestionnaire, requestPolicyDraft } from "@assay/documents";
import { z } from "zod";
import { defineRoute } from "../../../../../../lib/api/define-route";
import { getQueueClient } from "../../../../../../lib/server/ops";

const Input = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("policy"), policyKey: z.string().min(1).max(60) }),
  NewQuestionnaire.extend({ kind: z.literal("questionnaire") }),
]);

/** Start a policy or questionnaire draft (TDD "API design": owner, admin), then its agent. */
export const POST = defineRoute({ input: Input, roles: ["owner", "admin"] }, async ({ input, ctx }) => {
  const common = { boss: await getQueueClient(), orgId: ctx.org.id, actor: { userId: ctx.user.id, role: ctx.role } };
  return input.kind === "policy" ? requestPolicyDraft({ ...common, policyKey: input.policyKey }) : createQuestionnaire({ ...common, input });
});
