import { evidence, withTenant } from "@assay/db";
import { and, asc, eq, gte, max } from "drizzle-orm";
import { genesisHash, payloadKey, recordHash, sha256 } from "./hash";
import type { ObjectStorage } from "./storage";

export type ChainHead = { seq: bigint; hash: Buffer };
export type VerifyResult = { ok: true; head: ChainHead | null } | { ok: false; brokenAt: bigint; reason: string };

const PAGE = 1000;
const DOWNLOADS_AT_ONCE = 25;

/**
 * Walks the org's chain in pages of 1,000 from `fromSeq` (default 1) and re-downloads every payload,
 * so a swapped file in storage is caught as well as an edited row. Returns the first broken record.
 */
export async function verifyChain(orgId: string, options: { storage: ObjectStorage; fromSeq?: bigint; /** Called after each record checks out. */ onProgress?: (seq: bigint) => void }): Promise<VerifyResult> {
  const { storage } = options;
  let expected = options.fromSeq ?? 1n;
  let prev: Buffer = genesisHash(orgId);
  if (expected > 1n) {
    const [before] = await withTenant(orgId, (tx) =>
      tx.select({ hash: evidence.hash }).from(evidence).where(and(eq(evidence.orgId, orgId), eq(evidence.seq, expected - 1n))),
    );
    if (!before) return broken(expected - 1n, `Record ${expected - 1n} is missing, so the chain can't be checked from ${expected}.`);
    prev = before.hash;
  }

  let head: ChainHead | null = null;
  for (;;) {
    const from = expected;
    const page = await withTenant(orgId, (tx) =>
      tx.select().from(evidence).where(and(eq(evidence.orgId, orgId), gte(evidence.seq, from))).orderBy(asc(evidence.seq)).limit(PAGE),
    );
    if (page.length === 0) return { ok: true, head };
    const payloads = await download(storage, [...new Set(page.map((r) => r.payloadKey))]);

    for (const r of page) {
      if (r.seq !== expected) return broken(expected, `Record ${expected} is missing: the chain jumps from ${expected - 1n} to ${r.seq}.`);
      if (!r.prevHash.equals(prev)) return broken(r.seq, "Its link to the previous record doesn't match, so a record before it was changed or removed.");
      if (r.payloadKey !== payloadKey(orgId, r.payloadSha256)) return broken(r.seq, "It points at a payload file other than the one its hash names.");
      const body = payloads.get(r.payloadKey);
      if (!body) return broken(r.seq, "Its stored payload is missing.");
      if (!sha256(body).equals(r.payloadSha256)) return broken(r.seq, "Its stored payload has changed since it was recorded.");
      if (!recordHash(prev, r.payloadSha256, r).equals(r.hash)) return broken(r.seq, "Its hash doesn't match its contents, so the record was edited.");
      prev = r.hash;
      head = { seq: r.seq, hash: r.hash };
      options.onProgress?.(r.seq);
      expected += 1n;
    }
  }
}

function broken(brokenAt: bigint, reason: string): VerifyResult {
  return { ok: false, brokenAt, reason };
}

async function download(storage: ObjectStorage, keys: string[]): Promise<Map<string, Uint8Array>> {
  const found = new Map<string, Uint8Array>();
  for (let i = 0; i < keys.length; i += DOWNLOADS_AT_ONCE) {
    const batch = keys.slice(i, i + DOWNLOADS_AT_ONCE);
    const bodies = await Promise.all(batch.map((k) => storage.get(k)));
    batch.forEach((k, j) => {
      const body = bodies[j];
      if (body) found.set(k, body);
    });
  }
  return found;
}

/** The last seq in the org's chain (0 when empty): how far a full verify has to go. */
export async function chainLength(orgId: string): Promise<bigint> {
  const [row] = await withTenant(orgId, (tx) => tx.select({ last: max(evidence.seq) }).from(evidence).where(eq(evidence.orgId, orgId)));
  return row?.last ?? 0n;
}
