const HERE = "http://assay.invalid";

/**
 * Only same-site relative paths. Resolved the way a browser would, because browsers read more as
 * "another site" than // and https:// do: they drop tabs and newlines, and treat \\ as /.
 */
export function safeNextPath(value: string | string[] | undefined, fallback = "/"): string {
  const next = Array.isArray(value) ? value[0] : value;
  if (!next?.startsWith("/") || !URL.canParse(next, HERE)) return fallback;
  const url = new URL(next, HERE);
  const path = `${url.pathname}${url.search}${url.hash}`;
  // "/.//evil.example" stays on this site but normalises to a path that wouldn't, so check that too.
  return url.origin === HERE && !path.startsWith("//") ? path : fallback;
}
