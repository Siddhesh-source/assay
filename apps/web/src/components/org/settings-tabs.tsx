"use client";

import { cn, focusRing } from "@assay/ui";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { settingsNav } from "./nav";

/** The three settings pages. Links, not tabs: each is its own page. */
export function SettingsTabs({ orgSlug }: { orgSlug: string }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Settings" className="flex gap-6 border-b border-line">
      {settingsNav(orgSlug).map((item) => (
        <Link
          key={item.href}
          href={item.href}
          aria-current={pathname === item.href ? "page" : undefined}
          className={cn("-mb-px flex h-10 items-center border-b-2 border-transparent text-body text-ink-muted hover:text-ink aria-[current=page]:border-accent aria-[current=page]:font-medium aria-[current=page]:text-ink", focusRing)}
        >
          {item.label}
        </Link>
      ))}
    </nav>
  );
}
