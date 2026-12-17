import { can } from "@assay/auth";
import { CRITERIA, listEvidence } from "@assay/views";
import type { Metadata } from "next";
import Link from "next/link";
import { ChainView } from "../../../components/evidence/chain-view";
import { EvidenceExplorer } from "../../../components/evidence/evidence-explorer";
import { ExportButtons } from "../../../components/evidence/export-buttons";
import { chainBlocks, filtersOf, parseEvidenceParams, TEST_OPTIONS } from "../../../lib/evidence-params";
import { getSessionContext } from "../../../lib/server/session";

export const metadata: Metadata = { title: "Evidence" };

type Props = { params: Promise<{ org: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function EvidencePage({ params, searchParams }: Props) {
  const { org } = await params;
  const ctx = await getSessionContext(org);
  const p = parseEvidenceParams(await searchParams);
  const [page, blocks] = await Promise.all([listEvidence(ctx.org.id, filtersOf(p)), chainBlocks(ctx.org.id)]);
  return (
    <div className="flex flex-col gap-8">
      <header className="flex items-end justify-between gap-6">
        <div className="flex flex-col gap-1">
          <h1 className="text-h1 font-semibold">Evidence</h1>
          <p className="text-dense text-ink-muted">Every test run, recorded in a hash chain. Open a record to see exactly what was checked.</p>
        </div>
        {ctx.role === "owner" || ctx.role === "admin" ? (
          <Link href={`/audit/${ctx.org.slug}`} prefetch={false} className="text-dense text-accent hover:underline">
            Preview the auditor portal
          </Link>
        ) : null}
      </header>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <EvidenceExplorer orgSlug={ctx.org.slug} basePath={`/${ctx.org.slug}/evidence`} records={page.records} next={page.next} params={p} criteria={CRITERIA} tests={TEST_OPTIONS} actions={<ExportButtons orgSlug={ctx.org.slug} from={p.from} to={p.to} />} />
        <aside aria-label="Evidence chain" className="lg:sticky lg:top-6">
          <ChainView orgSlug={ctx.org.slug} blocks={blocks} canVerify={can(ctx.role, "ledger:verify")} />
        </aside>
      </div>
    </div>
  );
}
