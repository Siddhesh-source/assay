import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { LiveUpdates } from "../../components/live/live-updates";
import { OrgHeader } from "../../components/org/org-header";
import { getSessionContext } from "../../lib/server/session";

type Props = { children: ReactNode; params: Promise<{ org: string }> };

/** Every /[org] page: members only. Non-members and expired auditors get a 404; auditors use the portal. */
export default async function OrgLayout({ children, params }: Props) {
  const { org: slug } = await params;
  const ctx = await getSessionContext(slug);
  if (ctx.role === "auditor") redirect(`/audit/${ctx.org.slug}`);
  return (
    <div className="min-h-dvh bg-bg">
      <OrgHeader orgName={ctx.org.name} orgSlug={ctx.org.slug} userEmail={ctx.user.email} />
      <LiveUpdates orgSlug={ctx.org.slug}>
        <main className="mx-auto w-full max-w-280 px-6 py-10">{children}</main>
      </LiveUpdates>
    </div>
  );
}
