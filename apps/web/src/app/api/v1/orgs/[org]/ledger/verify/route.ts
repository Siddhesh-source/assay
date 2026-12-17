import { AppError } from "@assay/auth";
import { z } from "zod";
import { defineRoute } from "../../../../../../../lib/api/define-route";
import { getEvidenceStorage } from "../../../../../../../lib/server/storage";
import { verifyStream } from "../../../../../../../lib/server/verify-stream";

export const dynamic = "force-dynamic";

/** Re-checks the org's whole evidence chain, streaming progress (TDD "API design": owner, auditor). */
export const GET = defineRoute({ input: z.object({}), roles: ["owner", "auditor"] }, async ({ request, ctx }) => {
  const storage = getEvidenceStorage();
  if (!storage) throw new AppError("internal", "The evidence store isn't configured on this server, so the chain can't be verified.");
  return new Response(verifyStream(ctx.org.id, ctx.user.id, request.signal, { storage }), {
    headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-cache, no-transform", "x-accel-buffering": "no" },
  });
});
