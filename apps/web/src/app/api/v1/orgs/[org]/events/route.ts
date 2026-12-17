import { z } from "zod";
import { defineRoute } from "../../../../../../lib/api/define-route";
import { eventStream, getEventHub } from "../../../../../../lib/server/events";

export const dynamic = "force-dynamic";

/** Live updates (TDD "Realtime"): run.finished, finding.changed, remediation.updated and policy.updated for this org. */
export const GET = defineRoute({ input: z.object({}), roles: ["owner", "admin", "engineer", "auditor"] }, async ({ request, ctx }) => {
  return new Response(eventStream(getEventHub(), ctx.org.id, request.signal), {
    headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-cache, no-transform", connection: "keep-alive", "x-accel-buffering": "no" },
  });
});
