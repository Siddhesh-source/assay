import { createHash } from "node:crypto";
import canonicalize from "canonicalize";

export const sha256 = (...parts: (Uint8Array | string)[]): Buffer =>
  parts.reduce((h, p) => h.update(p), createHash("sha256")).digest();

/** RFC 8785 canonical JSON, so the same value always hashes the same. */
export function canonical(value: unknown): string {
  const text = canonicalize(value);
  if (text === undefined) throw new Error("Evidence payload must be JSON-serialisable.");
  return text;
}

/** h_0 = sha256(org_id). */
export const genesisHash = (orgId: string): Buffer => sha256(orgId);

/** h_n = sha256(h_{n-1} || sha256(payload_n) || canon(meta_n)). */
export function recordHash(prevHash: Uint8Array, payloadSha: Uint8Array, meta: { seq: bigint; testRunId: string; recordedAt: Date }): Buffer {
  return sha256(prevHash, payloadSha, canonical({ seq: meta.seq.toString(), testRunId: meta.testRunId, recordedAt: meta.recordedAt.toISOString() }));
}

export const payloadKey = (orgId: string, payloadSha: Uint8Array): string =>
  `org/${orgId}/evidence/${Buffer.from(payloadSha).toString("hex")}.json`;
