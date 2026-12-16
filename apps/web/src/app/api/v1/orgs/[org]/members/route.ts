import { can, listMembers } from "@assay/auth";
import { z } from "zod";
import { defineRoute } from "../../../../../../lib/api/define-route";

export const GET = defineRoute(
  { input: z.object({}), roles: ["owner", "admin", "engineer", "auditor"] },
  async ({ ctx }) => ({
    members: await listMembers(ctx.org.id),
    viewer: { userId: ctx.user.id, role: ctx.role, canManage: can(ctx.role, "member:change-role") },
  }),
);
