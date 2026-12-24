"use client";

import { Badge, Button, PageHeader, SettingsSection, Table, TableBody, TableCell, TableFrame, TableHead, TableHeader, TableRow, type BadgeTone } from "@assay/ui";
import { useState, type ReactNode } from "react";
import { SystemMark } from "../system-mark";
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
      <PageHeader title="Integrations" description="The systems Assay reads to test your controls, always read-only, and the Slack channel it posts to." />

      {open ? (
        <AwsConnect key={open.resume?.id ?? "new"} orgSlug={orgSlug} resume={open.resume} onDone={() => setOpen(null)} />
      ) : null}

      <SettingsSection
        id="aws-heading" mark={<SystemMark system="aws" className="size-10" />}
        title="AWS accounts"
        description="Sign-in, encryption, public storage, logging and backups, through a role you create."
        actions={
          canConnect && !open ? (
            <Button size="sm" onClick={() => setOpen({ resume: null })}>
              Connect AWS account
            </Button>
          ) : null
        }
      >
        {integrations.length === 0 ? (
          <p className="text-body text-ink-muted">
              {canConnect
                ? "No AWS accounts yet. Connect one above to start testing."
                : "No AWS accounts yet. An owner or admin can connect one."}
            </p>
        ) : (
          <TableFrame>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Account</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="max-md:hidden">Last verified</TableHead>
                  <TableHead className="max-md:hidden">Problem</TableHead>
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
                    <TableCell className="text-ink-muted max-md:hidden">{formatDate(i.verifiedAt)}</TableCell>
                    <TableCell className="max-w-120 text-ink-muted max-md:hidden">{i.status === "active" ? "—" : (i.lastError?.reason ?? "—")}</TableCell>
                    {canConnect ? (
                      <TableCell className="text-right">
                        {i.status !== "active" ? (
                          <Button variant="ghost" size="sm" onClick={() => setOpen({ resume: i })} aria-label={`Finish setup for ${i.accountId}`}>
                            Finish setup
                          </Button>
                        ) : null}
                      </TableCell>
                    ) : null}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableFrame>
        )}
      </SettingsSection>
      {children}
    </div>
  );
}
