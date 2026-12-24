import { getPublicTrust } from "@assay/trust";
import { revalidateTag, unstable_cache } from "next/cache";
import { cache } from "react";

const MAX_SLUG = 40;
const tag = (slug: string) => `trust:${slug}`;

/**
 * What the public trust page shows, at most a minute behind the latest checks. The data is cached
 * rather than the page: a cached page would repeat its CSP nonce to every visitor.
 */
export const loadPublicTrust = cache(async (slug: string) => {
  if (slug.length > MAX_SLUG) return null;
  return unstable_cache(() => getPublicTrust(slug), ["public-trust", slug], { revalidate: 60, tags: [tag(slug)] })();
});

/** After a settings change: the next visit reads the database, so unpublishing takes effect at once. */
export function forgetPublicTrust(slug: string): void {
  revalidateTag(tag(slug), { expire: 0 });
}
