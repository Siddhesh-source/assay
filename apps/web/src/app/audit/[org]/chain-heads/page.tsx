import { listChainHeads } from "@assay/views";
import { Card, HashChip, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@assay/ui";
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
      <header className="flex flex-col gap-1">
        <h1 className="text-h1 font-semibold">Chain heads</h1>
        <p className="text-dense text-ink-muted">
          Each night the last record&apos;s seq and hash are published. Note one down: later, the record at that seq must still have that hash, so the history before it can&apos;t have been rewritten.
        </p>
      </header>
      {heads.length === 0 ? (
        <Card className="flex flex-col items-start gap-2 px-6 py-8">
          <p className="text-body font-medium">No chain heads published yet.</p>
          <p className="text-body text-ink-muted">The first is published the night after the first evidence is recorded.</p>
        </Card>
      ) : (
        <Card>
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
        </Card>
      )}
    </>
  );
}
