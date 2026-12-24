"use client";

import { Alert, Badge, Button, EmptyState, Table, TableBody, TableCell, TableFrame, TableHead, TableHeader, TableRow } from "@assay/ui";
import type { PolicyAcceptance, PolicyRow } from "@assay/views";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, ApiError } from "../../lib/client/api";
import { formatDate } from "../../lib/format";
import { POLICY_STATUS } from "./status";

type Props = { orgSlug: string; policies: PolicyRow[]; acceptance?: Record<string, PolicyAcceptance>; canDraft: boolean };

/** The standard policy set: where each stands, who has accepted it, and drafting for owners and admins. */
export function PoliciesView({ orgSlug, policies, acceptance = {}, canDraft }: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const undrafted = policies.filter((p) => p.status === "not_drafted");
  const approved = policies.filter((p) => p.approvedVersion !== null).length;
  const toAccept = Object.values(acceptance).filter((a) => a.mineAt === null).length;

  async function draft(keys: string[]) {
    setBusy(keys.length > 1 ? "all" : (keys[0] ?? null));
    setError(null);
    try {
      for (const policyKey of keys) await api(`/api/v1/orgs/${encodeURIComponent(orgSlug)}/documents`, { method: "POST", body: { kind: "policy", policyKey } });
      router.refresh();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Couldn't start the draft. Try again.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-4">
        <p className="text-body font-medium" data-testid="policies-summary">
          {approved} of {policies.length} approved
          {toAccept > 0 ? `, ${toAccept} waiting for you to accept` : ""}
        </p>
        {canDraft && undrafted.length > 0 ? (
          <Button variant="secondary" size="sm" onClick={() => draft(undrafted.map((p) => p.key))} disabled={busy !== null}>
            {busy === "all" ? "Starting drafts…" : `Draft the ${undrafted.length === policies.length ? "whole set" : `${undrafted.length} not drafted`}`}
          </Button>
        ) : null}
      </div>
      {error ? <Alert tone="critical">{error}</Alert> : null}
      {undrafted.length === policies.length ? (
        <EmptyState title="No policies drafted yet.">{canDraft ? "Fill in the company profile, then draft the set. Each draft cites your real settings and asks you about anything it can't see." : "An owner or admin drafts and approves policies."}</EmptyState>
      ) : null}
      <TableFrame>
        <Table aria-label="Policies">
          <TableHeader>
            <TableRow>
              <TableHead>Policy</TableHead>
              <TableHead className="w-28">Criteria</TableHead>
              <TableHead className="w-44">Status</TableHead>
              <TableHead className="w-32">Updated</TableHead>
              {canDraft ? (
                <TableHead className="w-24">
                  <span className="sr-only">Actions</span>
                </TableHead>
              ) : null}
            </TableRow>
          </TableHeader>
          <TableBody>
            {policies.map((p) => {
              const status = POLICY_STATUS[p.status];
              const accepted = acceptance[p.key];
              const newerDraft = p.approvedVersion !== null && p.status !== "approved";
              return (
                <TableRow key={p.key} data-testid={`policy-${p.key}`}>
                  <TableCell className="max-w-96">
                    <Link href={`/${orgSlug}/policies/${p.key}`} className="block truncate text-body font-medium hover:underline">
                      {p.title}
                    </Link>
                    <span className="block truncate text-dense text-ink-muted">{p.purpose}</span>
                  </TableCell>
                  <TableCell className="text-ink-muted">{p.criteria.join(", ")}</TableCell>
                  <TableCell>
                    <Badge tone={status.tone}>{status.label}</Badge>
                    {p.latestVersion ? (
                      <span className="mt-0.5 block text-dense text-ink-muted tabular-nums">
                        Version {p.latestVersion}
                        {newerDraft ? `, version ${p.approvedVersion} approved` : ""}
                        {accepted ? `, accepted by ${accepted.accepted} of ${accepted.people}` : ""}
                      </span>
                    ) : null}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-ink-muted tabular-nums">{p.updatedAt ? formatDate(p.updatedAt) : "—"}</TableCell>
                  {canDraft ? (
                    <TableCell>
                      {p.status === "not_drafted" || p.status === "failed" ? (
                        <Button size="sm" variant="ghost" onClick={() => draft([p.key])} disabled={busy !== null} aria-label={`Draft ${p.title}`}>
                          {busy === p.key ? "Starting…" : "Draft"}
                        </Button>
                      ) : null}
                    </TableCell>
                  ) : null}
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </TableFrame>
    </div>
  );
}
