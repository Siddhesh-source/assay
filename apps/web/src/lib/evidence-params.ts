import { CATALOGUE, EvidenceFilters, listEvidence } from "@assay/views";
import type { ChainBlock } from "../components/evidence/chain-view";
import type { EvidenceParams } from "./evidence-href";

// Server side of the explorer's URL state (it validates with @assay/views). The client uses
// ./evidence-href, which has no server imports.

type Raw = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? null;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Lenient: a value that doesn't parse is dropped instead of failing the page. */
export function parseEvidenceParams(raw: Raw): EvidenceParams {
  const pick = <K extends "criterion" | "test" | "from" | "to" | "before">(key: K) => {
    const value = one(raw[key]);
    return value && EvidenceFilters.safeParse({ [key]: value }).success ? value : null;
  };
  let from = pick("from");
  let to = pick("to");
  if (from && to && from > to) [from, to] = [to, from];
  const r = one(raw.r);
  return { criterion: pick("criterion"), test: pick("test"), from, to, before: pick("before"), r: r && UUID.test(r) ? r : null };
}

export const filtersOf = (p: EvidenceParams): EvidenceFilters => ({
  ...(p.criterion ? { criterion: p.criterion } : {}),
  ...(p.test ? { test: p.test } : {}),
  ...(p.from ? { from: p.from } : {}),
  ...(p.to ? { to: p.to } : {}),
  ...(p.before ? { before: p.before } : {}),
});

/** Tests in id order, for the explorer's test filter. */
export const TEST_OPTIONS = [...CATALOGUE.values()].map((t) => ({ id: t.id, title: t.title })).sort((a, b) => a.id.localeCompare(b.id, "en", { numeric: true }));

/** How many of the newest records the chain view draws. */
export const CHAIN_BLOCKS = 8;

/** The newest records, oldest of them first: the order Verify sweeps in. */
export async function chainBlocks(orgId: string): Promise<ChainBlock[]> {
  const { records } = await listEvidence(orgId, {}, CHAIN_BLOCKS);
  return records.map((r) => ({ seq: r.seq, hash: r.hash, testId: r.testId })).reverse();
}
