import { chainHeads, evidence, newId, withTenant } from "@assay/db";
import { and, desc, eq, lt } from "drizzle-orm";

export type PublishedHead = { date: string; seq: bigint; hash: Buffer };

/**
 * Publishes the org's chain head for a UTC date: the last record that entered the ledger on or
 * before that day. Idempotent per org and date; once written, a head never changes. Null when the
 * org has no evidence by then.
 */
export async function publishChainHead(orgId: string, date: string): Promise<PublishedHead | null> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error(`publishChainHead: "${date}" is not a yyyy-mm-dd date`);
  const endOfDay = new Date(`${date}T00:00:00.000Z`);
  endOfDay.setUTCDate(endOfDay.getUTCDate() + 1);

  return withTenant(orgId, async (tx) => {
    const [existing] = await tx.select().from(chainHeads).where(and(eq(chainHeads.orgId, orgId), eq(chainHeads.date, date)));
    if (existing) return { date, seq: existing.seq, hash: existing.hash };

    const [head] = await tx
      .select({ seq: evidence.seq, hash: evidence.hash })
      .from(evidence)
      .where(and(eq(evidence.orgId, orgId), lt(evidence.createdAt, endOfDay)))
      .orderBy(desc(evidence.seq))
      .limit(1);
    if (!head) return null;

    const [written] = await tx
      .insert(chainHeads)
      .values({ id: newId(), orgId, date, seq: head.seq, hash: head.hash })
      .onConflictDoNothing()
      .returning();
    // Lost a race with a concurrent publish: the row that won is the head.
    if (!written) {
      const [winner] = await tx.select().from(chainHeads).where(and(eq(chainHeads.orgId, orgId), eq(chainHeads.date, date)));
      return winner ? { date, seq: winner.seq, hash: winner.hash } : null;
    }
    return { date, seq: written.seq, hash: written.hash };
  });
}
