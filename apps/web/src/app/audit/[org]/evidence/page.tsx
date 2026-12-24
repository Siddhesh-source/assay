import { can } from "@assay/auth";
import { CRITERIA, listEvidence } from "@assay/views";
import { PageHeader } from "@assay/ui";
import type { Metadata } from "next";
import { ChainView } from "../../../../components/evidence/chain-view";
import { EvidenceExplorer } from "../../../../components/evidence/evidence-explorer";
import { ExportButtons } from "../../../../components/evidence/export-buttons";
import { chainBlocks, filtersOf, parseEvidenceParams, TEST_OPTIONS } from "../../../../lib/evidence-params";
import { getPortalContext } from "../../../../lib/server/portal";

export const metadata: Metadata = { title: "Evidence · Auditor portal" };

type Props = { params: Promise<{ org: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function PortalEvidence({ params, searchParams }: Props) {
  const { org } = await params;
  const query = await searchParams;
  const ctx = await getPortalContext(org, "/evidence", query);
  const p = parseEvidenceParams(query);
  const [page, blocks] = await Promise.all([listEvidence(ctx.org.id, filtersOf(p)), chainBlocks(ctx.org.id)]);
  return (
    <>
      <PageHeader title="Evidence" description="Every test run, recorded in a hash chain. Open a record for its raw payload; Verify re-checks every record and payload." />
      <div className="grid items-start gap-x-10 gap-y-8 xl:grid-cols-[minmax(0,1fr)_15rem]">
        <EvidenceExplorer orgSlug={ctx.org.slug} basePath={`/audit/${ctx.org.slug}/evidence`} records={page.records} next={page.next} params={p} criteria={CRITERIA} tests={TEST_OPTIONS} actions={<ExportButtons orgSlug={ctx.org.slug} from={p.from} to={p.to} />} />
        <aside aria-label="Evidence chain" className="xl:sticky xl:top-8">
          <ChainView orgSlug={ctx.org.slug} blocks={blocks} canVerify={can(ctx.role, "ledger:verify")} />
        </aside>
      </div>
    </>
  );
}
