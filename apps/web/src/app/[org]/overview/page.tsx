import { can } from "@assay/auth";
import { listIntegrations } from "@assay/connectors";
import { getReadiness } from "@assay/views";
import type { Metadata } from "next";
import { OverviewView } from "../../../components/overview/overview-view";
import { RunScan } from "../../../components/overview/run-scan";
import { getSessionContext } from "../../../lib/server/session";

export const metadata: Metadata = { title: "Overview" };

type Props = { params: Promise<{ org: string }> };

/** "How ready are we and what is next", in five seconds (TDD "Key screens"). */
export default async function OverviewPage({ params }: Props) {
  const { org } = await params;
  const ctx = await getSessionContext(org);
  const [readiness, integrations] = await Promise.all([getReadiness(ctx.org.id), listIntegrations(ctx.org.id)]);
  const active = integrations.filter((i) => i.status === "active").map((i) => i.id);
  const scan = can(ctx.role, "integration:sync") && active.length > 0 ? <RunScan orgSlug={ctx.org.slug} integrationIds={active} /> : null;
  return <OverviewView orgSlug={ctx.org.slug} readiness={readiness} now={new Date()} canConnect={can(ctx.role, "integration:create")} scan={scan} />;
}
