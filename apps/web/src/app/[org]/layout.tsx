import { getWaiting } from "@assay/views";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { LiveUpdates } from "../../components/live/live-updates";
import { AppShell } from "../../components/org/app-shell";
import { appCommands, appNav, settingsItem } from "../../components/org/nav";
import { getSessionContext } from "../../lib/server/session";

type Props = { children: ReactNode; params: Promise<{ org: string }> };

/** Every /[org] page: members only. Non-members and expired auditors get a 404; auditors use the portal. */
export default async function OrgLayout({ children, params }: Props) {
  const { org: slug } = await params;
  const ctx = await getSessionContext(slug);
  if (ctx.role === "auditor") redirect(`/audit/${ctx.org.slug}`);
  const { name, slug: org } = ctx.org;
  const waiting = await getWaiting(ctx.org.id);
  return (
    <AppShell orgName={name} userEmail={ctx.user.email} homeHref={`/${org}`} nav={appNav(org, waiting)} footerNav={[settingsItem(org)]} commands={appCommands(org)}>
      <LiveUpdates orgSlug={org}>{children}</LiveUpdates>
    </AppShell>
  );
}
