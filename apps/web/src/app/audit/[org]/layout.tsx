import { Alert } from "@assay/ui";
import type { ReactNode } from "react";
import { AppShell } from "../../../components/org/app-shell";
import { getSessionContext } from "../../../lib/server/session";

type Props = { children: ReactNode; params: Promise<{ org: string }> };

/** The auditor portal (TDD "Auditor portal"): the same data as the app, read-only, its own layout. */
export default async function PortalLayout({ children, params }: Props) {
  const { org: slug } = await params;
  const ctx = await getSessionContext(slug, `/audit/${slug}`);
  const base = `/audit/${ctx.org.slug}`;
  return (
    <AppShell
      orgName={ctx.org.name}
      userEmail={ctx.user.email}
      homeHref={base}
      tag="Auditor portal"
      prefetch={false}
      nav={[
        { href: base, label: "Controls", icon: "controls" },
        { href: `${base}/evidence`, label: "Evidence", icon: "evidence" },
        { href: `${base}/policies`, label: "Policies", icon: "policies" },
        { href: `${base}/chain-heads`, label: "Chain heads", icon: "chain" },
      ]}
    >
      <div className="flex flex-col gap-8">
        {ctx.role === "auditor" ? null : (
          <Alert tone="info">
            <span className="font-medium">You&apos;re previewing the auditor portal.</span> This is what auditors you invite see. Their page views and requests are recorded in the audit log.
          </Alert>
        )}
        {children}
      </div>
    </AppShell>
  );
}
