import { requestPolicyDraft } from "@assay/documents";
import { z } from "zod";
import { defineRoute } from "../../../../../../lib/api/define-route";
import { getQueueClient } from "../../../../../../lib/server/ops";

/** Start a draft (TDD "API design": owner, admin): a new drafting version, then agent.policy. */
export const POST = defineRoute(
  { input: z.object({ kind: z.literal("policy"), policyKey: z.string().min(1).max(60) }), roles: ["owner", "admin"] },
  async ({ input, ctx }) => requestPolicyDraft({ boss: await getQueueClient(), orgId: ctx.org.id, policyKey: input.policyKey, actor: { userId: ctx.user.id, role: ctx.role } }),
);
