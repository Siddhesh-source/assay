import { auditLog, newId, type AuditAction, type DbOrTx } from "@assay/db";

export async function writeAudit(
  db: DbOrTx,
  entry: {
    orgId: string;
    actorUserId: string | null;
    action: AuditAction;
    targetType?: string;
    targetId?: string;
    details?: Record<string, unknown>;
  },
): Promise<void> {
  await db.insert(auditLog).values({ id: newId(), ...entry, details: entry.details ?? {} });
}
