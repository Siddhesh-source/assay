import type { SampleRecord } from "./sample";

/** SHA-256 of some text, as hex. The server and the browser each bring their own. */
export type Sha256Hex = (text: string) => string | Promise<string>;

/** Each hash covers the record and the hash before it, so changing one record changes every hash after it. */
export async function chainHashes(records: readonly SampleRecord[], genesis: string, sha256: Sha256Hex): Promise<string[]> {
  const hashes: string[] = [];
  let previous = await sha256(genesis);
  for (const r of records) {
    previous = await sha256(`${previous}\n${r.seq}\n${r.text}`);
    hashes.push(previous);
  }
  return hashes;
}

/** Index of the first record whose hash isn't the one on file, or -1. */
export const firstBroken = (recorded: readonly string[], now: readonly string[]): number => recorded.findIndex((h, i) => h !== now[i]);
