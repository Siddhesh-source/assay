import { listChainHeads } from "@assay/views";
import { EmptyState, HashChip, PageHeader, Table, TableBody, TableCell, TableFrame, TableHead, TableHeader, TableRow } from "@assay/ui";
import type { Metadata } from "next";
import { getPortalContext } from "../../../../lib/server/portal";

export const metadata: Metadata = { title: "Chain heads · Auditor portal" };

type Props = { params: Promise<{ org: string }> };

/** The daily published heads (TDD "Chain heads"): proof that history wasn't rewritten later. */
export default async function PortalChainHeads({ params }: Props) {
  const { org } = await params;
  const ctx = await getPortalContext(org, "/chain-heads");
  const heads = await listChainHeads(ctx.org.id);
  return (
    <>
      <PageHeader title="Chain heads" description="Each night the last record's seq and hash are published. Note one down: later, the record at that seq must still have that hash, so the history before it can't have been rewritten." />
      {heads.length === 0 ? (
        <EmptyState title="No chain heads published yet.">The first is published the night after the first evidence is recorded.</EmptyState>
      ) : (
        <TableFrame>
          <Table aria-label="Published chain heads">
            <TableHeader>
              <TableRow>
                <TableHead>Date (UTC)</TableHead>
                <TableHead>Seq</TableHead>
                <TableHead>Hash</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {heads.map((h) => (
                <TableRow key={h.date} data-testid={`head-${h.date}`}>
                  <TableCell className="tabular-nums">{h.date}</TableCell>
                  <TableCell className="font-mono text-mono tabular-nums">#{h.seq}</TableCell>
                  <TableCell>
                    <HashChip hash={h.hash} label={`Chain head ${h.date} hash`} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {heads.length >= 90 ? <p className="border-t border-line px-3 py-2 text-dense text-ink-muted">Showing the latest 90 days.</p> : null}
        </TableFrame>
      )}
    </>
  );
}
