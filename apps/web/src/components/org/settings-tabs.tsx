"use client";

import { cn, focusRing } from "@assay/ui";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { settingsNav } from "./nav";

/** The three settings pages. Links, not tabs: each is its own page. */
export function SettingsTabs({ orgSlug }: { orgSlug: string }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Settings" className="flex gap-1 self-start rounded-control border border-line bg-rail p-1">
      {settingsNav(orgSlug).map((item) => (
        <Link
          key={item.href}
          href={item.href}
          aria-current={pathname === item.href ? "page" : undefined}
          className={cn("inline-flex h-8 cursor-pointer items-center rounded-sm px-3 text-dense font-medium text-ink-muted transition-colors hover:text-ink aria-[current=page]:bg-surface aria-[current=page]:text-ink aria-[current=page]:shadow-raised aria-[current=page]:ring-1 aria-[current=page]:ring-line", focusRing)}
        >
          {item.label}
        </Link>
      ))}
    </nav>
  );
}
