import { AppError, writeAudit } from "@assay/auth";
import { withTenant } from "@assay/db";
import { getEvidencePayload } from "@assay/views";
import { z } from "zod";
import { defineRoute } from "../../../../../../../../lib/api/define-route";
import { getEvidenceStorage } from "../../../../../../../../lib/server/storage";

/**
 * One record's payload, read through the app (not a signed URL) so access is checked and audited
 * every time. The payload is checked against its recorded hash before it is returned.
 */
export const GET = defineRoute({ input: z.object({}), roles: ["owner", "admin", "engineer", "auditor"] }, async ({ params, ctx }) => {
  const id = z.uuid().safeParse(params.id);
  const found = id.success ? await getEvidencePayload(ctx.org.id, id.data, getEvidenceStorage()) : null;
  if (!found) throw new AppError("not_found", "That evidence record doesn't exist in this organisation.");
  await withTenant(ctx.org.id, (tx) =>
    writeAudit(tx, { orgId: ctx.org.id, actorUserId: ctx.user.id, action: "evidence.viewed", targetType: "evidence", targetId: found.record.id, details: { seq: found.record.seq, payload: found.payload.status } }),
  );
  return found;
});
