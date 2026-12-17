import { getControlMatrix, type ControlRow, type TestStanding } from "@assay/views";
import { Badge, Card, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, type BadgeTone } from "@assay/ui";
import type { Metadata } from "next";
import { formatDate } from "../../../lib/format";
import { getPortalContext } from "../../../lib/server/portal";

export const metadata: Metadata = { title: "Controls · Auditor portal" };

type Props = { params: Promise<{ org: string }> };

const CONTROL: Record<ControlRow["status"], { label: string; tone: BadgeTone }> = {
  passing: { label: "Passing", tone: "pass" },
  failing: { label: "Failing", tone: "warn" },
  no_evidence: { label: "No evidence yet", tone: "neutral" },
};
const TEST: Record<TestStanding, string> = { pass: "Passed", fail: "Failed", error: "Couldn't run", not_applicable: "Not applicable", not_run: "Not run yet" };

/** Each SOC 2 criterion Assay covers, the tests that evidence it and their latest result. */
export default async function PortalControls({ params }: Props) {
  const { org } = await params;
  const ctx = await getPortalContext(org, "");
  const matrix = await getControlMatrix(ctx.org.id);
  const anyEvidence = matrix.some((c) => c.status !== "no_evidence");
  return (
    <>
      <header className="flex flex-col gap-1">
        <h1 className="text-h1 font-semibold">Controls</h1>
        <p className="text-dense text-ink-muted">Each Trust Services criterion Assay tests, the automated tests mapped to it and their latest result. Every result is a record in the evidence chain.</p>
      </header>
      {anyEvidence ? null : (
        <Card className="flex flex-col items-start gap-2 px-6 py-8">
          <p className="text-body font-medium">No evidence yet.</p>
          <p className="text-body text-ink-muted">Results appear here after the organisation&apos;s first test run.</p>
        </Card>
      )}
      <Card>
        <Table aria-label="Controls and their tests">
          <TableHeader>
            <TableRow>
              <TableHead className="w-24">Criterion</TableHead>
              <TableHead className="w-40">Status</TableHead>
              <TableHead>Tests</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {matrix.map((c) => (
              <TableRow key={c.criterion} data-testid={`control-${c.criterion}`}>
                <TableCell className="align-top font-mono text-mono">{c.criterion}</TableCell>
                <TableCell className="align-top">
                  <Badge tone={CONTROL[c.status].tone}>{CONTROL[c.status].label}</Badge>
                </TableCell>
                <TableCell>
                  <ul className="flex flex-col gap-1">
                    {c.tests.map((t) => (
                      <li key={t.id} className="flex flex-wrap gap-x-2 text-dense">
                        <span className="font-mono text-mono">{t.id}</span>
                        <span>{t.title}</span>
                        <span className="text-ink-muted">
                          · {TEST[t.status]}
                          {t.lastRunAt ? `, ${formatDate(t.lastRunAt)}` : ""}
                        </span>
                      </li>
                    ))}
                  </ul>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    </>
  );
}
