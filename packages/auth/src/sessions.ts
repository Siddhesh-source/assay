import { sessions, type Db } from "@assay/db";
import { eq } from "drizzle-orm";

/** Deletes a session row, signing that device out. */
export async function revokeSession(db: Db, sessionId: string): Promise<void> {
  await db.delete(sessions).where(eq(sessions.id, sessionId));
}
