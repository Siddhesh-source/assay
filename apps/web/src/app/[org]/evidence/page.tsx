import { CRITERIA, listEvidence } from "@assay/views";
import type { Metadata } from "next";
import { EvidenceExplorer } from "../../../components/evidence/evidence-explorer";
import { filtersOf, parseEvidenceParams, TEST_OPTIONS } from "../../../lib/evidence-params";
import { getSessionContext } from "../../../lib/server/session";

export const metadata: Metadata = { title: "Evidence" };

type Props = { params: Promise<{ org: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function EvidencePage({ params, searchParams }: Props) {
  const { org } = await params;
  const ctx = await getSessionContext(org);
  const p = parseEvidenceParams(await searchParams);
  const page = await listEvidence(ctx.org.id, filtersOf(p));
  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-1">
        <h1 className="text-h1 font-semibold">Evidence</h1>
        <p className="text-dense text-ink-muted">Every test run, recorded in a hash chain. Open a record to see exactly what was checked.</p>
      </header>
      <EvidenceExplorer orgSlug={ctx.org.slug} basePath={`/${ctx.org.slug}/evidence`} records={page.records} next={page.next} params={p} criteria={CRITERIA} tests={TEST_OPTIONS} />
    </div>
  );
}
