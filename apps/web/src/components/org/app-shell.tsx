"use client";

import { Button, cn, Drawer, DrawerContent, DrawerTrigger, focusRing, LogoMark } from "@assay/ui";
import { LogOut, Menu } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { authClient } from "../../lib/client/auth-client";
import { CommandMenu } from "./command-menu";
import { currentHref, NAV_ICONS, type Command, type NavItem } from "./nav";

type Props = {
  orgName: string;
  userEmail: string;
  nav: NavItem[];
  /** Pinned to the bottom, away from daily work. */
  footerNav?: NavItem[];
  homeHref: string;
  /** What ⌘K can open; no menu without any. */
  commands?: Command[];
  /** What this is when it isn't the app itself, such as "Auditor portal". */
  tag?: string;
  /** Off where every page view is audited, so a prefetch is never recorded as a visit. */
  prefetch?: boolean;
  children: ReactNode;
};

/** The frame around every signed-in page: a sidebar from 1024 px, a top bar with a menu below that. */
export function AppShell(props: Props) {
  const { orgName, homeHref, prefetch, children } = props;
  const [menuOpen, setMenuOpen] = useState(false);
  return (
    <div className="min-h-dvh bg-bg lg:grid lg:grid-cols-[14.5rem_minmax(0,1fr)]">
      <a href="#main" className={cn("sr-only z-50 rounded-control bg-surface px-3 py-2 text-body focus:not-sr-only focus:fixed focus:top-3 focus:left-3", focusRing)}>
        Skip to content
      </a>

      <div className="flex h-14 items-center justify-between gap-4 border-b border-line bg-rail px-4 lg:hidden">
        <Link href={homeHref} prefetch={prefetch} className="flex min-w-0 items-center gap-2.5 text-body font-semibold">
          <LogoMark />
          <span className="truncate">{orgName}</span>
        </Link>
        <Drawer open={menuOpen} onOpenChange={setMenuOpen}>
          <DrawerTrigger asChild>
            <Button variant="ghost" aria-label="Open menu">
              <Menu aria-hidden strokeWidth={1.5} />
            </Button>
          </DrawerTrigger>
          <DrawerContent title="Menu" className="max-w-80">
            <div className="flex min-h-full flex-col gap-6">
              <Navigation {...props} onNavigate={() => setMenuOpen(false)} />
            </div>
          </DrawerContent>
        </Drawer>
      </div>

      <aside className="sticky top-0 hidden h-dvh flex-col gap-5 overflow-y-auto border-r border-line bg-rail px-3 py-5 lg:flex">
        <Link href={homeHref} prefetch={prefetch} title={orgName} className={cn("flex items-center gap-2.5 rounded-control px-2 py-1", focusRing)}>
          <LogoMark className="size-7" />
          <span className="flex min-w-0 flex-col">
            <span className="truncate text-body font-semibold">{orgName}</span>
            <span className="text-dense text-ink-muted">{props.tag ?? "Assay"}</span>
          </span>
        </Link>
        {props.commands ? <CommandMenu commands={props.commands} /> : null}
        <Navigation {...props} />
      </aside>

      <main id="main" tabIndex={-1} className="min-w-0 outline-none max-lg:min-h-dvh">
        <div className="mx-auto w-full max-w-320 px-4 py-6 sm:px-6 lg:px-10 lg:py-9">{children}</div>
      </main>
    </div>
  );
}

function Navigation({ nav, footerNav = [], userEmail, prefetch, onNavigate }: Props & { onNavigate?: () => void }) {
  const here = currentHref([...nav, ...footerNav], usePathname());
  const list = (items: NavItem[]) => (
    <ul className="flex flex-col gap-0.5">
      {items.map((item) => {
        const Icon = NAV_ICONS[item.icon];
        return (
          <li key={item.href}>
            <Link
              href={item.href}
              prefetch={prefetch}
              onClick={onNavigate}
              aria-current={here === item.href ? "page" : undefined}
              className={cn(
                "flex h-9 items-center gap-2.5 rounded-control px-2 text-body font-medium text-ink-muted transition-colors duration-(--motion-instant-duration) ease-instant hover:bg-ink/5 hover:text-ink",
                "aria-[current=page]:bg-surface aria-[current=page]:text-ink aria-[current=page]:shadow-raised aria-[current=page]:ring-1 aria-[current=page]:ring-line max-lg:h-11",
                focusRing,
              )}
            >
              <Icon aria-hidden strokeWidth={1.5} className={cn("size-4 shrink-0", here === item.href && "text-accent")} />
              {item.label}
              {item.count ? (
                <span className="ml-auto text-dense tabular-nums" aria-label={`${item.count} waiting`}>
                  {item.count}
                </span>
              ) : null}
            </Link>
          </li>
        );
      })}
    </ul>
  );
  return (
    <>
      <nav aria-label="Organisation" className="flex flex-1 flex-col justify-between gap-6">
        {list(nav)}
        {footerNav.length > 0 ? list(footerNav) : null}
      </nav>
      <Account email={userEmail} />
    </>
  );
}

function Account({ email }: { email: string }) {
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);

  async function signOut() {
    setSigningOut(true);
    await authClient.signOut();
    router.push("/sign-in");
    router.refresh();
  }

  return (
    <div className="flex items-center gap-1 border-t border-line pt-3 pl-2">
      <span title={email} className="min-w-0 flex-1 truncate text-dense text-ink-muted">
        {email}
      </span>
      <Button variant="ghost" size="sm" className="px-2" onClick={signOut} disabled={signingOut} aria-label="Sign out" title="Sign out">
        <LogOut aria-hidden strokeWidth={1.5} />
      </Button>
    </div>
  );
}
