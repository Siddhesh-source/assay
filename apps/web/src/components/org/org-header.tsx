"use client";

import { Button } from "@assay/ui";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { authClient } from "../../lib/client/auth-client";

type Props = { orgName: string; orgSlug: string; userEmail: string };

export function OrgHeader({ orgName, orgSlug, userEmail }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const nav = [
    { href: `/${orgSlug}/overview`, label: "Overview" },
    { href: `/${orgSlug}/findings`, label: "Findings" },
    { href: `/${orgSlug}/evidence`, label: "Evidence" },
    { href: `/${orgSlug}/settings/members`, label: "Members" },
    { href: `/${orgSlug}/settings/integrations`, label: "Integrations" },
  ];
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
        <nav aria-label="Organisation" className="flex items-center gap-6">
          <Link href={`/${orgSlug}`} className="text-body font-semibold">
            {orgName}
          </Link>
          {nav.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              aria-current={pathname === item.href ? "page" : undefined}
              className="text-body text-ink-muted hover:text-ink aria-[current=page]:font-medium aria-[current=page]:text-ink"
            >
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-3">
          <span className="text-dense text-ink-muted">{userEmail}</span>
          <Button variant="ghost" size="sm" onClick={signOut} disabled={signingOut}>
            {signingOut ? "Signing out…" : "Sign out"}
          </Button>
        </div>
      </div>
    </header>
  );
}
