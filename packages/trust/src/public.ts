import { findOrgBySlug } from "@assay/db";
import { getControlMatrix, listChainHeads, listPolicies } from "@assay/views";
import { getTrustSettings } from "./settings";

/** Everything a stranger can see. A part the org hasn't switched on is null, not hidden by the page. */
export type PublicTrust = {
  name: string;
  slug: string;
  headline: string;
  intro: string;
  /** Passing checks by name. The rest are only counted: naming what fails would hand out a target list. */
  controls: { passing: { id: string; title: string }[]; total: number } | null;
  verified: { lastCheckedAt: string | null; chainHead: { date: string; seq: string; hash: string } | null } | null;
  policies: string[] | null;
  acceptRequests: boolean;
};

/** Null when there is no such org or its page isn't published: a visitor can't tell which. */
export async function getPublicTrust(slug: string): Promise<PublicTrust | null> {
  const org = await findOrgBySlug(slug);
  if (!org) return null;
  const settings = await getTrustSettings(org.id);
  if (!settings.published) return null;

  const [matrix, heads, policies] = await Promise.all([
    settings.showControls || settings.showLastVerified ? getControlMatrix(org.id) : [],
    settings.showLastVerified ? listChainHeads(org.id, {}, 1) : [],
    settings.showPolicies ? listPolicies(org.id) : [],
  ]);
  // A test can serve several criteria; count it once, and only if it ran and applies.
  const tests = [...new Map(matrix.flatMap((c) => c.tests).map((t) => [t.id, t])).values()].filter((t) => t.status !== "not_run" && t.status !== "not_applicable");
  const checkedAt = tests.map((t) => t.lastRunAt ?? "").sort().at(-1);
  return {
    name: org.name,
    slug: org.slug,
    headline: settings.headline || `Security at ${org.name}`,
    intro: settings.intro,
    controls: settings.showControls ? { passing: tests.filter((t) => t.status === "pass").map(({ id, title }) => ({ id, title })), total: tests.length } : null,
    verified: settings.showLastVerified ? { lastCheckedAt: checkedAt || null, chainHead: heads[0] ?? null } : null,
    policies: settings.showPolicies ? policies.filter((p) => p.approvedVersion !== null).map((p) => p.title) : null,
    acceptRequests: settings.acceptRequests,
  };
}
