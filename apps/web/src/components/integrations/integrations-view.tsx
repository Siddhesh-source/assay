"use client";

import { Badge, Button, Card, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, type BadgeTone } from "@assay/ui";
import { useState, type ReactNode } from "react";
import { formatDate } from "../../lib/format";
import { AwsConnect } from "./aws-connect";
import type { IntegrationRow } from "./types";

/** `children`: the other providers' sections, rendered on the server. */
type Props = { orgSlug: string; canConnect: boolean; integrations: IntegrationRow[]; children?: ReactNode };

const STATUS: Record<IntegrationRow["status"], { label: string; tone: BadgeTone }> = {
  pending: { label: "Waiting for verify", tone: "neutral" },
  active: { label: "Connected", tone: "pass" },
  error: { label: "Can't connect", tone: "critical" },
  revoked: { label: "Disconnected", tone: "neutral" },
};

export function IntegrationsView({ orgSlug, canConnect, integrations, children }: Props) {
  // Which flow is open: a new account, or finishing a pending/broken one.
  const [open, setOpen] = useState<{ resume: IntegrationRow | null } | null>(
    canConnect && integrations.length === 0 ? { resume: null } : null,
  );

  return (
    <div className="flex flex-col gap-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-2">
          <h1 className="text-h1 font-semibold">Integrations</h1>
          <p className="text-body text-ink-muted">Systems Assay reads to test your controls, always read-only, and the Slack channel it posts alerts to.</p>
        </div>
        {canConnect && !open ? (
          <Button variant="primary" onClick={() => setOpen({ resume: null })}>
            Connect AWS account
          </Button>
        ) : null}
      </div>

      {open ? (
        <AwsConnect key={open.resume?.id ?? "new"} orgSlug={orgSlug} resume={open.resume} onDone={() => setOpen(null)} />
      ) : null}

      <section aria-labelledby="aws-heading" className="flex flex-col gap-3">
        <h2 id="aws-heading" className="text-h2 font-semibold">
          AWS accounts
        </h2>
        {integrations.length === 0 ? (
          <Card className="px-6 py-8 text-center">
            <p className="text-body text-ink-muted">
              {canConnect
                ? "No AWS accounts yet. Connect one above to start testing."
                : "No AWS accounts yet. An owner or admin can connect one."}
            </p>
          </Card>
        ) : (
          <Card>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Account</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Last verified</TableHead>
                  <TableHead>Problem</TableHead>
                  {canConnect ? <TableHead className="w-0"><span className="sr-only">Actions</span></TableHead> : null}
                </TableRow>
              </TableHeader>
              <TableBody>
                {integrations.map((i) => (
                  <TableRow key={i.id} data-testid={`aws-${i.accountId}`}>
                    <TableCell className="font-mono text-mono">{i.accountId}</TableCell>
                    <TableCell>
                      <Badge tone={STATUS[i.status].tone}>{STATUS[i.status].label}</Badge>
                    </TableCell>
                    <TableCell className="text-ink-muted">{formatDate(i.verifiedAt)}</TableCell>
                    <TableCell className="max-w-120 text-ink-muted">{i.status === "active" ? "—" : (i.lastError?.reason ?? "—")}</TableCell>
                    {canConnect ? (
                      <TableCell className="text-right">
                        {i.status !== "active" ? (
                          <Button variant="ghost" size="sm" onClick={() => setOpen({ resume: i })} aria-label={`Finish connecting ${i.accountId}`}>
                            Finish setup
                          </Button>
                        ) : null}
                      </TableCell>
                    ) : null}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        )}
      </section>
      {children}
    </div>
  );
}
