import { AppError, changeRole, removeMember } from "@assay/auth";
import { z } from "zod";
import { defineRoute } from "../../../../../../../lib/api/define-route";
import { isoDateInput, roleInput, uuidParam } from "../../../../../../../lib/api/inputs";
import { getDb } from "../../../../../../../lib/server/db";

function targetUserId(params: Record<string, string>): string {
  const parsed = uuidParam.safeParse(params.userId);
  if (!parsed.success) throw new AppError("not_found", "That person is not a member of this organisation.");
  return parsed.data;
}

export const PATCH = defineRoute(
  { input: z.object({ role: roleInput, accessExpiresAt: isoDateInput }), roles: ["owner", "admin"] },
  async ({ input, params, ctx }) => {
    await changeRole(getDb(), {
      actor: { userId: ctx.user.id, role: ctx.role },
      orgId: ctx.org.id,
      userId: targetUserId(params),
      role: input.role,
      accessExpiresAt: input.accessExpiresAt ?? null,
    });
    return { ok: true };
  },
);

export const DELETE = defineRoute(
  { input: z.object({}), roles: ["owner", "admin"] },
  async ({ params, ctx }) => {
    await removeMember(getDb(), {
      actor: { userId: ctx.user.id, role: ctx.role },
      orgId: ctx.org.id,
      userId: targetUserId(params),
    });
    return { ok: true };
  },
);
