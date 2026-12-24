"use client";

import { Alert, cn, DrawerContent, focusRing, HashChip, Proof, Skeleton } from "@assay/ui";
import type { EvidencePayload } from "@assay/views";
import { useEffect, useState } from "react";
import { api, ApiError } from "../../lib/client/api";
import { formatDateTime } from "../../lib/format";
import { RUN_STATUS } from "./status";

type State = { kind: "loading" } | { kind: "error"; message: string } | { kind: "ready"; data: EvidencePayload };

/**
 * One ledger record and its payload, read-only. The payload is fetched through the audited route.
 * Mount it with key={recordId}: each record starts from its own loading state.
 */
export function PayloadDrawer({ orgSlug, recordId }: { orgSlug: string; recordId: string }) {
  const [state, setState] = useState<State>({ kind: "loading" });

  useEffect(() => {
    let live = true;
    api<EvidencePayload>(`/api/v1/orgs/${encodeURIComponent(orgSlug)}/evidence/${recordId}/payload`)
      .then((data) => live && setState({ kind: "ready", data }))
      .catch((error: unknown) => live && setState({ kind: "error", message: error instanceof ApiError ? error.message : "Couldn't load this record. Try again." }));
    return () => {
      live = false;
    };
  }, [orgSlug, recordId]);

  if (state.kind === "loading") {
    return (
      <DrawerContent title="Loading record…" aria-busy="true">
        <div className="flex flex-col gap-3">
          <Skeleton className="h-4 w-1/2" />
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="h-48 w-full" />
        </div>
      </DrawerContent>
    );
  }
  if (state.kind === "error") {
    return (
      <DrawerContent title="Record didn't load">
        <Alert tone="critical">{state.message}</Alert>
      </DrawerContent>
    );
  }

  const { record, payload, payloadSha256 } = state.data;
  return (
    <DrawerContent title={`Record #${record.seq}`} description={`${record.testId} · ${record.testTitle}`}>
      <div className="flex flex-col gap-6">
        <dl className="grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-2 text-dense">
          <dt className="text-ink-muted">Recorded</dt>
          <dd className="tabular-nums">{formatDateTime(record.recordedAt)}</dd>
          <dt className="text-ink-muted">Result</dt>
          <dd>{RUN_STATUS[record.status].label}</dd>
          <dt className="text-ink-muted">Criteria</dt>
          <dd>{record.criteria.join(", ") || "None mapped"}</dd>
          <dt className="text-ink-muted">Hash</dt>
          <dd>
            <HashChip hash={record.hash} label={`Record ${record.seq} hash`} />
          </dd>
          <dt className="text-ink-muted">Previous hash</dt>
          <dd>
            <HashChip hash={record.prevHash} label={`Record ${record.seq} previous hash`} />
          </dd>
          <dt className="text-ink-muted">Payload sha256</dt>
          <dd>
            <HashChip hash={payloadSha256} label={`Record ${record.seq} payload sha256`} />
          </dd>
        </dl>

        <section aria-labelledby="payload-heading" className="flex flex-col gap-2">
          <h3 id="payload-heading" className="text-h2">
            Payload
          </h3>
          {payload.status === "ok" ? (
            <>
              <p className="text-dense text-ink-muted">Matches the sha256 recorded in the ledger. Read-only.</p>
              <Proof className="overflow-hidden rounded-card">
                <pre tabIndex={0} aria-label={`Payload of record ${record.seq}`} className={cn("max-h-[60vh] overflow-auto rounded-card p-5 font-mono text-mono whitespace-pre", focusRing)}>
                  {JSON.stringify(payload.json, null, 2)}
                </pre>
              </Proof>
            </>
          ) : (
            <Alert tone="critical">{payload.reason}</Alert>
          )}
        </section>
      </div>
    </DrawerContent>
  );
}
