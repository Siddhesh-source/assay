import { can } from "@assay/auth";
import { CRITERIA, listEvidence } from "@assay/views";
import { Button, PageHeader } from "@assay/ui";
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
    <div className="flex flex-col gap-7">
      <PageHeader
        title="Evidence"
        description="Every test run, recorded in a hash chain. Open a record to see exactly what was checked."
        actions={
          ctx.role === "owner" || ctx.role === "admin" ? (
            <Button asChild size="sm">
              <Link href={`/audit/${ctx.org.slug}`} prefetch={false}>
                Preview the auditor portal
              </Link>
            </Button>
          ) : null
        }
      />
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 xl:grid-cols-[minmax(0,1fr)_17.5rem]">
        <EvidenceExplorer orgSlug={ctx.org.slug} basePath={`/${ctx.org.slug}/evidence`} records={page.records} next={page.next} params={p} criteria={CRITERIA} tests={TEST_OPTIONS} actions={<ExportButtons orgSlug={ctx.org.slug} from={p.from} to={p.to} />} />
        <aside aria-label="Evidence chain" className="xl:sticky xl:top-9">
          <ChainView orgSlug={ctx.org.slug} blocks={blocks} canVerify={can(ctx.role, "ledger:verify")} />
        </aside>
      </div>
    </div>
  );
}
