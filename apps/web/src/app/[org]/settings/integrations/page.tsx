import { can } from "@assay/auth";
import { listIntegrations } from "@assay/connectors";
import type { Metadata } from "next";
import { IntegrationsView } from "../../../../components/integrations/integrations-view";
import { stackLinkFor } from "../../../../lib/server/aws";
import { getSessionContext } from "../../../../lib/server/session";

export const metadata: Metadata = { title: "Integrations" };

type Props = { params: Promise<{ org: string }> };

export default async function IntegrationsPage({ params }: Props) {
  const { org: slug } = await params;
  const ctx = await getSessionContext(slug, `/${slug}/settings/integrations`);
  const integrations = await listIntegrations(ctx.org.id);
  return (
    <IntegrationsView
      orgSlug={ctx.org.slug}
      canConnect={can(ctx.role, "integration:create")}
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
    />
  );
}
