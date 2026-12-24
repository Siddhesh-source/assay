import { CircleGauge, FileText, Fingerprint, Link2, ListChecks, MessageSquareText, Settings2, TriangleAlert, type LucideIcon } from "lucide-react";

/** Icons by name: the auditor portal's items come from a server layout, which can't pass components. */
export const NAV_ICONS = {
  overview: CircleGauge,
  findings: TriangleAlert,
  evidence: Fingerprint,
  policies: FileText,
  questionnaires: MessageSquareText,
  settings: Settings2,
  controls: ListChecks,
  chain: Link2,
} as const satisfies Record<string, LucideIcon>;

export type NavItem = {
  href: string;
  label: string;
  icon: keyof typeof NAV_ICONS;
  /** Pages under this path also count as here. Defaults to `href`. */
  within?: string;
};

/** Daily work, in the order it happens. Everything you set up once is behind Settings. */
export const appNav = (orgSlug: string): NavItem[] => [
  { href: `/${orgSlug}/overview`, label: "Overview", icon: "overview" },
  { href: `/${orgSlug}/findings`, label: "Findings", icon: "findings" },
  { href: `/${orgSlug}/evidence`, label: "Evidence", icon: "evidence" },
  { href: `/${orgSlug}/policies`, label: "Policies", icon: "policies" },
  { href: `/${orgSlug}/questionnaires`, label: "Questionnaires", icon: "questionnaires" },
];

export const settingsItem = (orgSlug: string): NavItem => ({ href: `/${orgSlug}/settings/integrations`, label: "Settings", icon: "settings", within: `/${orgSlug}/settings` });

export const settingsNav = (orgSlug: string) => [
  { href: `/${orgSlug}/settings/integrations`, label: "Integrations" },
  { href: `/${orgSlug}/settings/members`, label: "Members" },
  { href: `/${orgSlug}/settings/trust`, label: "Trust page" },
];

/** The most specific item that contains this path, so a portal's root item isn't always "here". */
export function currentHref(items: readonly NavItem[], pathname: string): string | null {
  const hits = items.filter((i) => pathname === i.href || pathname.startsWith(`${i.within ?? i.href}/`));
  return hits.sort((a, b) => b.href.length - a.href.length)[0]?.href ?? null;
}
