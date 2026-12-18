import { Alert } from "@assay/ui";
import type { ReactNode } from "react";
import { OrgHeader } from "../../../components/org/org-header";
import { getSessionContext } from "../../../lib/server/session";

type Props = { children: ReactNode; params: Promise<{ org: string }> };

/** The auditor portal (TDD "Auditor portal"): the same data as the app, read-only, its own layout. */
export default async function PortalLayout({ children, params }: Props) {
  const { org: slug } = await params;
  const ctx = await getSessionContext(slug, `/audit/${slug}`);
  const base = `/audit/${ctx.org.slug}`;
  return (
    <div className="min-h-dvh bg-bg">
      <OrgHeader
        orgName={ctx.org.name}
        orgSlug={ctx.org.slug}
        userEmail={ctx.user.email}
        homeHref={base}
        tag="Auditor portal"
        prefetch={false}
        nav={[
          { href: base, label: "Controls" },
          { href: `${base}/evidence`, label: "Evidence" },
          { href: `${base}/policies`, label: "Policies" },
          { href: `${base}/chain-heads`, label: "Chain heads" },
        ]}
      />
      <main className="mx-auto flex w-full max-w-280 flex-col gap-8 px-6 py-10">
        {ctx.role === "auditor" ? null : (
          <Alert tone="info">
            <span className="font-medium">You&apos;re previewing the auditor portal.</span> This is what auditors you invite see. Their page views and requests are recorded in the audit log.
          </Alert>
        )}
        {children}
      </main>
    </div>
  );
}
