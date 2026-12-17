import { Badge, Card, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@assay/ui";
import { listPolicies } from "@assay/views";
import type { Metadata } from "next";
import Link from "next/link";
import { formatDate } from "../../../../lib/format";
import { getPortalContext } from "../../../../lib/server/portal";

export const metadata: Metadata = { title: "Policies · Auditor portal" };

type Props = { params: Promise<{ org: string }> };

/** Approved policies only: drafts are the company's work in progress, not something to audit. */
export default async function PortalPolicies({ params }: Props) {
  const { org } = await params;
  const ctx = await getPortalContext(org, "/policies");
  const approved = (await listPolicies(ctx.org.id)).filter((p) => p.approvedVersion !== null);
  const base = `/audit/${ctx.org.slug}/policies`;
  return (
    <>
      <header className="flex flex-col gap-1">
        <h1 className="text-h1 font-semibold">Policies</h1>
        <p className="text-dense text-ink-muted">The approved version of each policy. Every statement about the company&apos;s systems cites the evidence record it came from.</p>
      </header>
      {approved.length === 0 ? (
        <Card className="flex flex-col items-start gap-2 px-6 py-8">
          <p className="text-body font-medium">No approved policies yet.</p>
          <p className="text-body text-ink-muted">Policies appear here once an owner or admin approves them.</p>
        </Card>
      ) : (
        <Card>
          <Table aria-label="Approved policies">
            <TableHeader>
              <TableRow>
                <TableHead>Policy</TableHead>
                <TableHead className="w-36">Criteria</TableHead>
                <TableHead className="w-28">Version</TableHead>
                <TableHead className="w-32">Updated</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {approved.map((p) => (
                <TableRow key={p.key} data-testid={`portal-policy-${p.key}`}>
                  <TableCell>
                    <Link prefetch={false} href={`${base}/${p.key}`} className="font-medium hover:underline">
                      {p.title}
                    </Link>
                  </TableCell>
                  <TableCell className="font-mono text-mono text-ink-muted">{p.criteria.join(" ")}</TableCell>
                  <TableCell>
                    <Badge tone="pass">v{p.approvedVersion} approved</Badge>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-ink-muted tabular-nums">{p.updatedAt ? formatDate(p.updatedAt) : "—"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}
    </>
  );
}
