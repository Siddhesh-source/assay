"use client";

import { Alert, Badge, Button, DrawerContent, HashChip, Kbd, Proof, Skeleton, Tabs, TabsContent, TabsList, TabsTrigger } from "@assay/ui";
import type { FindingDetail, FixDetail } from "@assay/views";
import { type ReactNode } from "react";
import { formatDateTime } from "../../lib/format";
import { RUN_STATUS } from "../evidence/status";
import { FactKey } from "./fact-key";
import { observedFacts } from "./observed";
import { ProposedFix } from "./proposed-fix";
import { EFFORT } from "./status";

export type FixAction = "draft" | "approve" | "discard";
export type FixState = { kind: "idle" } | { kind: "sending"; action: FixAction } | { kind: "error"; message: string };

type Props = { detail: FindingDetail | null; canFix: boolean; /** Open on the proposed fix. */ startOnFix?: boolean; fixState: FixState; onDraftFix: () => void; onDecide: (fix: FixDetail, decision: "approve" | "discard") => void };

const RUN_LABEL = { first: "First seen", latest: "Latest run", resolved: "Resolved by" } as const;

export function FindingDrawer({ detail, canFix, startOnFix = false, fixState, onDraftFix, onDecide }: Props) {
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
      className={detail.fix ? "max-w-200" : undefined}
      description={<span className="font-mono text-mono break-all">{detail.resourceRef}</span>}
      footer={<FixFooter detail={detail} canFix={canFix} state={fixState} onDraftFix={onDraftFix} onDecide={onDecide} />}
    >
      {detail.fix ? (
        <Tabs key={detail.id} defaultValue={startOnFix ? "fix" : "details"}>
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
  const { explanation } = detail;
  return (
    <div className="flex flex-col gap-8">
      <Part id="explain-heading" title="Why it matters">
        {explanation ? (
          <p className="text-read">{explanation.why_it_matters}</p>
        ) : (
          <p className="text-read text-ink-muted" role="status">
            Explaining… {detail.title} failed for this resource; a plain-English explanation appears here shortly.
          </p>
        )}
      </Part>

      <Proof className="flex flex-col gap-4 rounded-card p-5">
        <Part id="observed-heading" title="What we saw">
          {explanation ? <p className="text-read">{explanation.what_we_saw}</p> : null}
          {detail.observed.status === "ok" ? (
            <dl aria-label="Observed values" className="font-mono text-mono">
              {observedFacts(detail.observed.values).map(([key, value]) => (
                <div key={key} className="flex flex-wrap justify-between gap-x-6 border-t border-stone-line py-2">
                  <FactKey name={key} />
                  <dd className="break-all">{value}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="text-ink-muted">{detail.observed.reason}</p>
          )}
        </Part>
      </Proof>

      {explanation ? (
        <div className="grid gap-x-8 gap-y-6 sm:grid-cols-[minmax(0,1fr)_9rem]">
          <Part id="auditor-heading" title="What an auditor looks for">
            <p className="text-read text-ink-muted">{explanation.auditor_angle}</p>
          </Part>
          <Part id="effort-heading" title="Effort to fix">
            <p className="text-read text-ink-muted">{EFFORT[explanation.effort]}</p>
          </Part>
        </div>
      ) : null}

      <Part id="evidence-heading" title="Evidence">
        {detail.evidence.length === 0 ? (
          <p className="text-ink-muted">No evidence records yet.</p>
        ) : (
          <ul className="divide-y divide-line border-y border-line text-dense">
            {detail.evidence.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5">
                <span className="font-medium">{RUN_LABEL[e.run]}</span>
                <span className="text-ink-muted tabular-nums">
                  #{e.seq}, {formatDateTime(e.recordedAt)}
                </span>
                <HashChip hash={e.hash} label={`Evidence #${e.seq} hash`} className="ml-auto" />
              </li>
            ))}
          </ul>
        )}
      </Part>

      <Part id="history-heading" title="Recent runs">
        <ol className="divide-y divide-line border-y border-line text-dense">
          {detail.history.map((h) => (
            <li key={h.id} className="flex items-center justify-between gap-3 py-2">
              <Badge tone={RUN_STATUS[h.status].tone}>{RUN_STATUS[h.status].label}</Badge>
              <span className="text-ink-muted tabular-nums">{formatDateTime(h.finishedAt)}</span>
            </li>
          ))}
        </ol>
      </Part>
      <p className="text-dense text-ink-muted">
        Check {detail.testId}, mapped to {detail.criteria.join(", ") || "no criteria"}.
      </p>
    </div>
  );
}

function Part({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2.5">
      <h3 id={id} className="text-h2">
        {title}
      </h3>
      {children}
    </section>
  );
}

function Note({ children }: { children: ReactNode }) {
  return <span className="text-dense text-ink-muted">{children}</span>;
}

/** The drawer's actions: draft a fix, then approve or discard it. One primary action at a time. */
function FixFooter({ detail, canFix, state, onDraftFix, onDecide }: Omit<Props, "detail" | "fixState" | "startOnFix"> & { detail: FindingDetail; state: FixState }) {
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
        <Kbd className="ml-2 border-bg/35 bg-transparent text-bg">f</Kbd>
      </Button>
    </div>
  );
}
