"use client";

import { Alert, Button, DrawerContent, HashChip, Kbd, Skeleton } from "@assay/ui";
import type { FindingDetail } from "@assay/views";
import { formatDateTime } from "../../lib/format";

export type FixState = { kind: "idle" } | { kind: "sending" } | { kind: "error"; message: string };

type Props = { detail: FindingDetail | null; canFix: boolean; fixState: FixState; onDraftFix: () => void };

const RUN_LABEL = { first: "First seen", latest: "Latest run", resolved: "Resolved by" } as const;
const EFFORT = { minutes: "A few minutes", hours: "A few hours", days: "A few days" } as const;
const RUN_STATUS = { pass: "Passed", fail: "Failed", error: "Couldn't run", not_applicable: "Not applicable" } as const;

/** Observed values as plain text: strings as they are, everything else as JSON. */
export function formatObserved(value: unknown): string {
  return typeof value === "string" ? value : JSON.stringify(value);
}

export function FindingDrawer({ detail, canFix, fixState, onDraftFix }: Props) {
  if (!detail) {
    return (
      <DrawerContent title="Loading finding…" aria-busy="true">
        <div className="flex flex-col gap-3">
          <Skeleton className="h-4 w-3/4" />
          <Skeleton className="h-4 w-1/2" />
          <Skeleton className="h-24 w-full" />
        </div>
      </DrawerContent>
    );
  }
  return (
    <DrawerContent title={detail.headline} description={<span className="font-mono text-mono break-all">{detail.resourceRef}</span>} footer={<FixAction detail={detail} canFix={canFix} state={fixState} onDraftFix={onDraftFix} />}>
      <div className="flex flex-col gap-6">
        <section aria-labelledby="explain-heading" className="flex flex-col gap-3">
          <h3 id="explain-heading" className="text-dense font-medium text-ink-muted">
            What&apos;s wrong
          </h3>
          {detail.explanation ? (
            <dl className="flex flex-col gap-3">
              <Item term="Why it matters">{detail.explanation.why_it_matters}</Item>
              <Item term="What we saw">{detail.explanation.what_we_saw}</Item>
              <Item term="What an auditor looks for">{detail.explanation.auditor_angle}</Item>
              <Item term="Effort to fix">{EFFORT[detail.explanation.effort]}</Item>
            </dl>
          ) : (
            <p className="text-ink-muted" role="status">
              Explaining… {detail.title} failed for this resource; a plain-English explanation appears here shortly.
            </p>
          )}
        </section>

        <section aria-labelledby="observed-heading" className="flex flex-col gap-2">
          <h3 id="observed-heading" className="text-dense font-medium text-ink-muted">
            Observed
          </h3>
          {detail.observed.status === "ok" ? (
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 font-mono text-mono">
              {Object.entries(detail.observed.values).map(([key, value]) => (
                <div key={key} className="contents">
                  <dt className="text-ink-muted">{key}</dt>
                  <dd className="break-all">{formatObserved(value)}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="text-ink-muted">{detail.observed.reason}</p>
          )}
        </section>

        <section aria-labelledby="evidence-heading" className="flex flex-col gap-2">
          <h3 id="evidence-heading" className="text-dense font-medium text-ink-muted">
            Evidence
          </h3>
          {detail.evidence.length === 0 ? (
            <p className="text-ink-muted">No evidence records yet.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {detail.evidence.map((e) => (
                <li key={e.id} className="flex items-center justify-between gap-3">
                  <span className="text-dense">
                    {RUN_LABEL[e.run]} · #{e.seq} · {formatDateTime(e.recordedAt)}
                  </span>
                  <HashChip hash={e.hash} label={`Evidence #${e.seq} hash`} />
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="history-heading" className="flex flex-col gap-2">
          <h3 id="history-heading" className="text-dense font-medium text-ink-muted">
            Recent runs
          </h3>
          <ol className="flex flex-col gap-1 text-dense">
            {detail.history.map((h) => (
              <li key={h.id} className="flex justify-between gap-3">
                <span>{RUN_STATUS[h.status]}</span>
                <span className="text-ink-muted tabular-nums">{formatDateTime(h.finishedAt)}</span>
              </li>
            ))}
          </ol>
        </section>
        <p className="text-dense text-ink-muted">
          {detail.testId} · {detail.criteria.join(", ") || "No criteria mapped"}
        </p>
      </div>
    </DrawerContent>
  );
}

function Item({ term, children }: { term: string; children: string }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-dense font-medium">{term}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function FixAction({ detail, canFix, state, onDraftFix }: { detail: FindingDetail; canFix: boolean; state: FixState; onDraftFix: () => void }) {
  const closed = detail.status === "resolved" || detail.status === "accepted_risk";
  if (closed) return <span className="text-dense text-ink-muted">{detail.status === "resolved" ? "Resolved." : "Risk accepted."}</span>;
  if (!detail.fixable) return <span className="text-dense text-ink-muted">This one needs a change outside your code.</span>;
  if (detail.fix) {
    return <span className="text-dense text-ink-muted">{detail.fix.status === "proposed" ? "A drafted fix is waiting for review." : "Fix requested. Assay is drafting it."}</span>;
  }
  if (!canFix) return <span className="text-dense text-ink-muted">Ask an engineer or admin to draft a fix.</span>;
  return (
    <div className="flex w-full items-center justify-end gap-3">
      {state.kind === "error" ? (
        <Alert tone="critical" className="mr-auto">
          {state.message}
        </Alert>
      ) : null}
      <Button variant="primary" onClick={onDraftFix} disabled={state.kind === "sending"}>
        {state.kind === "sending" ? "Requesting…" : "Draft fix"}
        <Kbd className="ml-2 border-on-accent/40 bg-transparent text-on-accent">f</Kbd>
      </Button>
    </div>
  );
}
