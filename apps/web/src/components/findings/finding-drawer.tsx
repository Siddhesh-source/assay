"use client";

import { Alert, Button, DrawerContent, HashChip, Kbd, Skeleton, Tabs, TabsContent, TabsList, TabsTrigger } from "@assay/ui";
import type { FindingDetail, FixDetail } from "@assay/views";
import { type ReactNode } from "react";
import { formatDateTime } from "../../lib/format";
import { ProposedFix } from "./proposed-fix";

export type FixAction = "draft" | "approve" | "discard";
export type FixState = { kind: "idle" } | { kind: "sending"; action: FixAction } | { kind: "error"; message: string };

type Props = { detail: FindingDetail | null; canFix: boolean; fixState: FixState; onDraftFix: () => void; onDecide: (fix: FixDetail, decision: "approve" | "discard") => void };

const RUN_LABEL = { first: "First seen", latest: "Latest run", resolved: "Resolved by" } as const;
const EFFORT = { minutes: "A few minutes", hours: "A few hours", days: "A few days" } as const;
const RUN_STATUS = { pass: "Passed", fail: "Failed", error: "Couldn't run", not_applicable: "Not applicable" } as const;

/** Observed values as plain text: strings as they are, everything else as JSON. */
export function formatObserved(value: unknown): string {
  return typeof value === "string" ? value : JSON.stringify(value);
}

export function FindingDrawer({ detail, canFix, fixState, onDraftFix, onDecide }: Props) {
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
    <DrawerContent
      title={detail.headline}
      description={<span className="font-mono text-mono break-all">{detail.resourceRef}</span>}
      footer={<FixFooter detail={detail} canFix={canFix} state={fixState} onDraftFix={onDraftFix} onDecide={onDecide} />}
    >
      {detail.fix ? (
        <Tabs key={detail.id} defaultValue="details">
          <TabsList aria-label="Finding">
            <TabsTrigger value="details">Details</TabsTrigger>
            <TabsTrigger value="fix">Proposed fix</TabsTrigger>
          </TabsList>
          <TabsContent value="details">
            <Details detail={detail} />
          </TabsContent>
          <TabsContent value="fix">
            <ProposedFix fix={detail.fix} />
          </TabsContent>
        </Tabs>
      ) : (
        <Details detail={detail} />
      )}
    </DrawerContent>
  );
}

function Details({ detail }: { detail: FindingDetail }) {
  return (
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

function Note({ children }: { children: ReactNode }) {
  return <span className="text-dense text-ink-muted">{children}</span>;
}

/** The drawer's actions: draft a fix, then approve or discard it. One primary action at a time. */
function FixFooter({ detail, canFix, state, onDraftFix, onDecide }: Omit<Props, "detail" | "fixState"> & { detail: FindingDetail; state: FixState }) {
  const closed = detail.status === "resolved" || detail.status === "accepted_risk";
  const fix = detail.fix;
  const sending = state.kind === "sending" ? state.action : null;
  const error = state.kind === "error" ? (
    <Alert tone="critical" className="mr-auto">
      {state.message}
    </Alert>
  ) : null;

  if (closed) return <Note>{detail.status === "resolved" ? "Resolved." : "Risk accepted."}</Note>;
  if (!detail.fixable) return <Note>This one needs a change outside your code.</Note>;
  if (fix?.status === "requested") return <Note>Fix requested. Assay is drafting it.</Note>;
  if (fix?.status === "approved") return <Note>{fix.prUrl ? "Pull request opened." : "Approved. Opening the pull request…"}</Note>;
  if (fix?.status === "merged") return <Note>Fix merged. Waiting for the next sync.</Note>;
  if (fix?.status === "proposed" && !canFix) return <Note>A drafted fix is waiting for an engineer or admin to review.</Note>;
  if (!canFix) return <Note>Ask an engineer or admin to draft a fix.</Note>;

  if (fix?.status === "proposed") {
    return (
      <div className="flex w-full items-center justify-end gap-3">
        {error}
        <Button onClick={() => onDecide(fix, "discard")} disabled={sending !== null}>
          {sending === "discard" ? "Discarding…" : "Discard"}
        </Button>
        <Button variant="primary" onClick={() => onDecide(fix, "approve")} disabled={sending !== null}>
          {sending === "approve" ? "Approving…" : "Approve and open PR"}
        </Button>
      </div>
    );
  }
  return (
    <div className="flex w-full items-center justify-end gap-3">
      {error}
      {fix?.status === "needs_human" ? (
        <Button onClick={() => onDecide(fix, "discard")} disabled={sending !== null}>
          {sending === "discard" ? "Discarding…" : "Discard"}
        </Button>
      ) : null}
      <Button variant="primary" onClick={onDraftFix} disabled={sending !== null}>
        {sending === "draft" ? "Requesting…" : fix ? "Draft again" : "Draft fix"}
        <Kbd className="ml-2 border-on-accent/40 bg-transparent text-on-accent">f</Kbd>
      </Button>
    </div>
  );
}
