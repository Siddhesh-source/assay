// Client-safe: the explorer's URL state and links. Parsing lives in ./evidence-params (server).

/** The explorer's URL state: the filters, a page cursor and the record open in the drawer. */
export type EvidenceParams = { criterion: string | null; test: string | null; from: string | null; to: string | null; before: string | null; r: string | null };

export const isFiltered = (p: EvidenceParams) => Boolean(p.criterion || p.test || p.from || p.to);

/** `basePath` is /<org>/evidence in the app or /audit/<org>/evidence in the auditor portal. */
export function evidenceHref(basePath: string, p: EvidenceParams): string {
  const q = new URLSearchParams();
  for (const key of ["criterion", "test", "from", "to", "before", "r"] as const) {
    const value = p[key];
    if (value) q.set(key, value);
  }
  const query = q.toString();
  return `${basePath}${query ? `?${query}` : ""}`;
}
