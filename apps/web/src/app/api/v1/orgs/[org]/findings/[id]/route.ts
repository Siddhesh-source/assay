import { AppError } from "@assay/auth";
import { getFinding } from "@assay/views";
import { z } from "zod";
import { defineRoute } from "../../../../../../../lib/api/define-route";
import { getEvidenceStorage } from "../../../../../../../lib/server/storage";

/** One finding: explanation, observed values, evidence hashes and history. */
export const GET = defineRoute({ input: z.object({}), roles: ["owner", "admin", "engineer", "auditor"] }, async ({ params, ctx }) => {
  const id = z.uuid().safeParse(params.id);
  const finding = id.success ? await getFinding(ctx.org.id, id.data, getEvidenceStorage()) : null;
  if (!finding) throw new AppError("not_found", "That finding doesn't exist in this organisation.");
  return finding;
});
