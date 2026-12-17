import { can } from "@assay/auth";
import { CRITERIA, listEvidence } from "@assay/views";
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
      <header className="flex flex-col gap-1">
        <h1 className="text-h1 font-semibold">Evidence</h1>
        <p className="text-dense text-ink-muted">Every test run, recorded in a hash chain. Open a record for its raw payload; Verify re-checks every record and payload.</p>
      </header>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <EvidenceExplorer orgSlug={ctx.org.slug} basePath={`/audit/${ctx.org.slug}/evidence`} records={page.records} next={page.next} params={p} criteria={CRITERIA} tests={TEST_OPTIONS} actions={<ExportButtons orgSlug={ctx.org.slug} from={p.from} to={p.to} />} />
        <aside aria-label="Evidence chain" className="lg:sticky lg:top-6">
          <ChainView orgSlug={ctx.org.slug} blocks={blocks} canVerify={can(ctx.role, "ledger:verify")} />
        </aside>
      </div>
    </>
  );
}
