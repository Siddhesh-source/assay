import { can } from "@assay/auth";
import { getReadiness } from "@assay/views";
import type { Metadata } from "next";
import { OverviewView } from "../../../components/overview/overview-view";
import { getSessionContext } from "../../../lib/server/session";

export const metadata: Metadata = { title: "Overview" };

type Props = { params: Promise<{ org: string }> };

/** "How ready are we and what is next", in five seconds (TDD "Key screens"). */
export default async function OverviewPage({ params }: Props) {
  const { org } = await params;
  const ctx = await getSessionContext(org);
  const readiness = await getReadiness(ctx.org.id);
  return <OverviewView orgSlug={ctx.org.slug} readiness={readiness} now={new Date()} canConnect={can(ctx.role, "integration:create")} />;
}
