"use client";

import { Alert, Button, Card } from "@assay/ui";
import type { PolicyAcceptance } from "@assay/views";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, ApiError } from "../../lib/client/api";
import { formatDate } from "../../lib/format";

type Props = { orgSlug: string; policyKey: string; acceptance: PolicyAcceptance; viewing: number | null; canAccept: boolean };

/** Acceptance of the version in force. The button is only there while that version is on screen. */
export function AcceptPolicy({ orgSlug, policyKey, acceptance, viewing, canAccept }: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { version, accepted, people, mineAt } = acceptance;

  async function accept() {
    setBusy(true);
    setError(null);
    try {
      await api(`/api/v1/orgs/${encodeURIComponent(orgSlug)}/policies/${policyKey}/accept`, { method: "POST", body: { version } });
      router.refresh();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "That didn't go through. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="flex flex-col gap-3 px-5 py-4" data-testid="policy-acceptance">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-body">
          {mineAt ? `You accepted version ${version} on ${formatDate(mineAt)}. ` : canAccept ? `Version ${version} is in force and needs your acceptance. ` : ""}
          <span className="text-ink-muted tabular-nums">
            Accepted by {accepted} of {people}.
          </span>
        </p>
        {mineAt || !canAccept ? null : viewing === version ? (
          <Button size="sm" onClick={accept} disabled={busy}>
            {busy ? "Saving…" : "I've read and accept this policy"}
          </Button>
        ) : (
          <Button asChild size="sm">
            <Link href={`/${orgSlug}/policies/${policyKey}?v=${version}`}>Read version {version}</Link>
          </Button>
        )}
      </div>
      {error ? <Alert tone="critical">{error}</Alert> : null}
    </Card>
  );
}
