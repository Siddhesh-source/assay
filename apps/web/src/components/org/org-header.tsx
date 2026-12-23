"use client";

import { Button } from "@assay/ui";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { authClient } from "../../lib/client/auth-client";

export type NavItem = { href: string; label: string };

type Props = {
  orgName: string;
  orgSlug: string;
  userEmail: string;
  /** Defaults to the app's own sections; the auditor portal passes its own. */
  nav?: NavItem[];
  homeHref?: string;
  /** A short label beside the org name, such as "Auditor portal". */
  tag?: string;
  /** Off where every page view is audited, so a prefetch is never recorded as a visit. */
  prefetch?: boolean;
};

export const appNav = (orgSlug: string): NavItem[] => [
  { href: `/${orgSlug}/overview`, label: "Overview" },
  { href: `/${orgSlug}/findings`, label: "Findings" },
  { href: `/${orgSlug}/evidence`, label: "Evidence" },
  { href: `/${orgSlug}/policies`, label: "Policies" },
  { href: `/${orgSlug}/questionnaires`, label: "Questionnaires" },
  { href: `/${orgSlug}/settings/members`, label: "Members" },
  { href: `/${orgSlug}/settings/integrations`, label: "Integrations" },
  { href: `/${orgSlug}/settings/trust`, label: "Trust page" },
];

export function OrgHeader({ orgName, orgSlug, userEmail, nav = appNav(orgSlug), homeHref = `/${orgSlug}`, tag, prefetch }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const [signingOut, setSigningOut] = useState(false);

  async function signOut() {
    setSigningOut(true);
    await authClient.signOut();
    router.push("/sign-in");
    router.refresh();
  }

  return (
    <header className="border-b border-line bg-surface">
      <div className="mx-auto flex h-14 w-full max-w-280 items-center justify-between gap-6 px-6">
        <nav aria-label="Organisation" className="flex shrink-0 items-center gap-5">
          <Link href={homeHref} prefetch={prefetch} title={orgName} className="max-w-40 shrink-0 truncate text-body font-semibold">
            {orgName}
          </Link>
          {tag ? <span className="-ml-3 whitespace-nowrap rounded-pill border border-line px-2 py-0.5 text-dense text-ink-muted">{tag}</span> : null}
          {nav.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              prefetch={prefetch}
              aria-current={pathname === item.href ? "page" : undefined}
              className="whitespace-nowrap text-body text-ink-muted hover:text-ink aria-[current=page]:font-medium aria-[current=page]:text-ink"
            >
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="flex min-w-0 items-center gap-3">
          <span title={userEmail} className="hidden truncate text-dense text-ink-muted xl:inline">{userEmail}</span>
          <Button variant="ghost" size="sm" className="shrink-0" onClick={signOut} disabled={signingOut}>
            {signingOut ? "Signing out…" : "Sign out"}
          </Button>
        </div>
      </div>
    </header>
  );
}
