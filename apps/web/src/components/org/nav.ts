import type { Waiting } from "@assay/views";
import { CircleGauge, FileText, Fingerprint, Globe, Link2, ListChecks, MessageSquareText, Plug, Settings2, TriangleAlert, UsersRound, type LucideIcon } from "lucide-react";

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
  members: UsersRound,
  trust: Globe,
  connect: Plug,
} as const satisfies Record<string, LucideIcon>;

export type NavItem = {
  href: string;
  label: string;
  icon: keyof typeof NAV_ICONS;
  /** Pages under this path also count as here. Defaults to `href`. */
  within?: string;
  /** How many things there need a person; nothing is shown for zero. */
  count?: number;
};

const NOTHING_WAITING: Waiting = { findings: 0, policies: 0, answers: 0 };

/** Daily work, in the order it happens. Everything you set up once is behind Settings. */
export const appNav = (orgSlug: string, waiting: Waiting = NOTHING_WAITING): NavItem[] => [
  { href: `/${orgSlug}/overview`, label: "Overview", icon: "overview" },
  { href: `/${orgSlug}/findings`, label: "Findings", icon: "findings", count: waiting.findings },
  { href: `/${orgSlug}/evidence`, label: "Evidence", icon: "evidence" },
  { href: `/${orgSlug}/policies`, label: "Policies", icon: "policies", count: waiting.policies },
  { href: `/${orgSlug}/questionnaires`, label: "Questionnaires", icon: "questionnaires", count: waiting.answers },
];

export const settingsItem = (orgSlug: string): NavItem => ({ href: `/${orgSlug}/settings/integrations`, label: "Settings", icon: "settings", within: `/${orgSlug}/settings` });

export const settingsNav = (orgSlug: string) => [
  { href: `/${orgSlug}/settings/integrations`, label: "Integrations" },
  { href: `/${orgSlug}/settings/members`, label: "Members" },
  { href: `/${orgSlug}/settings/trust`, label: "Trust page" },
];

export type Command = { href: string; label: string; icon: keyof typeof NAV_ICONS; /** Other words people type for it. */ also?: string };

/** What ⌘K can open. */
export const appCommands = (orgSlug: string): Command[] => [
  ...appNav(orgSlug).map(({ href, label, icon }) => ({ href, label, icon })),
  { href: `/${orgSlug}/settings/integrations`, label: "Integrations", icon: "settings", also: "settings aws github google workspace slack connect" },
  { href: `/${orgSlug}/settings/members`, label: "Members", icon: "members", also: "settings invite people team roles" },
  { href: `/${orgSlug}/settings/trust`, label: "Trust page", icon: "trust", also: "settings public buyers" },
  { href: `/${orgSlug}/setup`, label: "Connect your systems", icon: "connect", also: "setup first scan" },
];

/** The most specific item that contains this path, so a portal's root item isn't always "here". */
export function currentHref(items: readonly NavItem[], pathname: string): string | null {
  const hits = items.filter((i) => pathname === i.href || pathname.startsWith(`${i.within ?? i.href}/`));
  return hits.sort((a, b) => b.href.length - a.href.length)[0]?.href ?? null;
}
