import { evidence, newId, type Tx } from "@assay/db";
import { desc, eq, sql } from "drizzle-orm";
import { canonical, genesisHash, payloadKey, recordHash, sha256 } from "./hash";
import type { ObjectStorage } from "./storage";

export type AppendInput = { orgId: string; testRunId: string; payload: unknown; recordedAt: Date };

/**
 * Appends one record to the org's chain inside the caller's withTenant transaction. Appends for an
 * org are serialised by an advisory lock held until the transaction ends, so `seq` is gapless.
 */
export async function appendEvidence(tx: Tx, input: AppendInput, storage: ObjectStorage): Promise<{ seq: bigint; hash: Buffer }> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${input.orgId}))`);

  // The payload is stored first: a record never points at bytes that aren't there.
  const body = Buffer.from(canonical(input.payload));
  const payloadSha = sha256(body);
  const key = payloadKey(input.orgId, payloadSha);
  await storage.putIfAbsent(key, body);

  const [head] = await tx
    .select({ seq: evidence.seq, hash: evidence.hash })
    .from(evidence)
    .where(eq(evidence.orgId, input.orgId))
    .orderBy(desc(evidence.seq))
    .limit(1);
  const seq = (head?.seq ?? 0n) + 1n;
  const prevHash = head?.hash ?? genesisHash(input.orgId);
  const hash = recordHash(prevHash, payloadSha, { seq, testRunId: input.testRunId, recordedAt: input.recordedAt });

  await tx.insert(evidence).values({
    seq,
    orgId: input.orgId,
    id: newId(),
    testRunId: input.testRunId,
    payloadKey: key,
    payloadSha256: payloadSha,
    prevHash: Buffer.from(prevHash),
    hash,
    recordedAt: input.recordedAt,
  });
  return { seq, hash };
}
