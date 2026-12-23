import { getSlackChannel } from "@assay/alerts";
import { can } from "@assay/auth";
import { listIntegrations } from "@assay/connectors";
import type { Metadata } from "next";
import { GitHubSection, type GitHubNotice } from "../../../../components/integrations/github-section";
import { GoogleSection, type GoogleNotice } from "../../../../components/integrations/google-section";
import { IntegrationsView } from "../../../../components/integrations/integrations-view";
import { SlackSection } from "../../../../components/integrations/slack-section";
import { stackLinkFor } from "../../../../lib/server/aws";
import { githubApp } from "../../../../lib/server/github";
import { canSealSecrets, googleWorkspaceClient } from "../../../../lib/server/google";
import { getSessionContext } from "../../../../lib/server/session";

export const metadata: Metadata = { title: "Integrations" };

type Props = { params: Promise<{ org: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

/** The ?github= query GitHub's callback sends back. */
function githubNotice(query: Record<string, string | string[] | undefined>): GitHubNotice {
  const value = typeof query.github === "string" ? query.github : null;
  if (value === "connected" || value === "requested") return { kind: value };
  if (value === "error") return { kind: "error", code: typeof query.code === "string" ? query.code : "unknown" };
  return null;
}

function googleNotice(query: Record<string, string | string[] | undefined>): GoogleNotice {
  if (query.google === "connected") return { kind: "connected" };
  if (query.google === "error") return { kind: "error", code: typeof query.code === "string" ? query.code : "unknown" };
  return null;
}

export default async function IntegrationsPage({ params, searchParams }: Props) {
  const { org: slug } = await params;
  const query = await searchParams;
  const ctx = await getSessionContext(slug, `/${slug}/settings/integrations`);
  const [integrations, channel] = await Promise.all([listIntegrations(ctx.org.id), getSlackChannel(ctx.org.id)]);
  const canConnect = can(ctx.role, "integration:create");
  return (
    <IntegrationsView
      orgSlug={ctx.org.slug}
      canConnect={canConnect}
      integrations={integrations
        .filter((i) => i.kind === "aws")
        .map((i) => ({
          id: i.id,
          kind: i.kind,
          accountId: i.accountId,
          status: i.status,
          externalId: i.externalId,
          verifiedAt: i.verifiedAt,
          lastError: i.lastError ?? null,
          stackLink: stackLinkFor(i),
        }))}
    >
      <GitHubSection
        orgSlug={ctx.org.slug}
        canConnect={canConnect}
        configured={githubApp() !== null}
        notice={githubNotice(query)}
        installs={integrations
          .filter((i) => i.kind === "github")
          .map((i) => ({ id: i.id, account: i.accountLogin ?? i.accountId, status: i.status, iacFolders: i.iacFolders }))}
      />
      <GoogleSection
        orgSlug={ctx.org.slug}
        canConnect={canConnect}
        configured={googleWorkspaceClient() !== null}
        notice={googleNotice(query)}
        workspaces={integrations
          .filter((i) => i.kind === "google")
          .map((i) => ({ id: i.id, customerId: i.accountId, status: i.status, departedCount: i.departedCount }))}
      />
      <SlackSection orgSlug={ctx.org.slug} canConnect={canConnect} configured={canSealSecrets()} channel={channel} />
    </IntegrationsView>
  );
}
