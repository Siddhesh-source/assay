import { withTenant } from "@assay/db";
import { writeAudit } from "./audit";

/**
 * docs/tdd.md "Auditor access": every request an auditor makes is written to audit_log. API routes
 * call this from defineRoute; portal pages call it when they render.
 */
export async function recordAuditorRequest(orgId: string, userId: string, request: { method: string; path: string; query?: Record<string, string> }): Promise<void> {
  await withTenant(orgId, (tx) =>
    writeAudit(tx, { orgId, actorUserId: userId, action: "auditor.request", targetType: "route", targetId: request.path, details: { method: request.method, query: request.query ?? {} } }),
  );
}
