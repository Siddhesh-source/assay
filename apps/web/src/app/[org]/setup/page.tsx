import { can } from "@assay/auth";
import { listIntegrations } from "@assay/connectors";
import { getScanProgress } from "@assay/views";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SetupView } from "../../../components/setup/setup-view";
import { githubNotice, googleNotice } from "../../../lib/connect-notices";
import { githubApp } from "../../../lib/server/github";
import { googleWorkspaceClient } from "../../../lib/server/google";
import { awsRow } from "../../../lib/server/integration-rows";
import { getSessionContext } from "../../../lib/server/session";

export const metadata: Metadata = { title: "Connect your systems" };

type Props = { params: Promise<{ org: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

/** Where a new org starts. People who can't connect systems go to the overview instead. */
export default async function SetupPage({ params, searchParams }: Props) {
  const { org: slug } = await params;
  const query = await searchParams;
  const ctx = await getSessionContext(slug, `/${slug}/setup`);
  if (!can(ctx.role, "integration:create")) redirect(`/${ctx.org.slug}/overview`);
  const [integrations, scan] = await Promise.all([listIntegrations(ctx.org.id), getScanProgress(ctx.org.id)]);
  const accounts = (kind: "github" | "google") => integrations.filter((i) => i.kind === kind).map((i) => ({ name: i.accountLogin ?? i.accountId, status: i.status }));
  return (
    <SetupView
      orgSlug={ctx.org.slug}
      aws={integrations.filter((i) => i.kind === "aws").map(awsRow)}
      github={{ configured: githubApp() !== null, accounts: accounts("github"), notice: githubNotice(query) }}
      google={{ configured: googleWorkspaceClient() !== null, accounts: accounts("google"), notice: googleNotice(query) }}
      scan={scan}
    />
  );
}
