import { AppError, type Role } from "@assay/auth";
import { requestScan } from "@assay/connectors";
import { getQueueClient } from "./ops";

/**
 * Scans a system the moment it connects, so nobody waits for the hourly sweep. Never fails the
 * connection itself: if the queue is down, the next sweep picks the system up.
 */
export async function startFirstScan(input: { orgId: string; integrationId: string; user: { id: string }; role: Role }): Promise<void> {
  try {
    await requestScan({ boss: await getQueueClient(), actor: { userId: input.user.id, role: input.role }, orgId: input.orgId, integrationId: input.integrationId });
  } catch (error) {
    if (error instanceof AppError) return; // scanned moments ago
    console.error(JSON.stringify({ level: "error", msg: "first scan not queued", integrationId: input.integrationId, error: error instanceof Error ? error.message : "unknown" }));
  }
}
