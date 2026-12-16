import { auditLog, newId, type AuditAction, type Tx } from "@assay/db";

export async function writeAudit(
  tx: Tx,
  entry: {
    orgId: string;
    actorUserId: string | null;
    action: AuditAction;
    targetType?: string;
    targetId?: string;
    details?: Record<string, unknown>;
  },
): Promise<void> {
  await tx.insert(auditLog).values({ id: newId(), ...entry, details: entry.details ?? {} });
}
