"use client";

import { Badge, Button, cn, Drawer, EmptyState, Field, focusRing, PageHeader, Select, SeverityDot, Table, TableBody, TableCell, TableFrame, TableHead, TableHeader, TableRow } from "@assay/ui";
import type { FindingDetail, FindingRow, FixDetail } from "@assay/views";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { startTransition, useCallback, useEffect, useOptimistic, useState } from "react";
import { ApiError, api } from "../../lib/client/api";
import { formatDate, resourceLabel } from "../../lib/format";
import { findingsHref, SEVERITY_OPTIONS, STATUS_OPTIONS, type FindingsParams } from "../../lib/findings-params";
import { SystemMark, systemOf } from "../system-mark";
import { FindingDrawer, type FixState } from "./finding-drawer";
import { FindingPreview } from "./finding-preview";
import { STATUS_BADGE } from "./status";

type Props = {
  orgSlug: string;
  findings: FindingRow[];
  /** More findings match than are shown. */
  more: boolean;
  params: FindingsParams;
  /** The finding named by `f`, loaded on the server; null while it loads or if it's gone. */
  detail: FindingDetail | null;
  canFix: boolean;
};

/** True when a key press belongs to a form control, not the screen's shortcuts. */
function typing(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.isContentEditable || ["INPUT", "SELECT", "TEXTAREA"].includes(target.tagName));
}

/**
 * The findings screen (TDD "Key screens"): j/k move the selection, Enter opens the drawer, f asks
 * for a fix, Escape closes. Filters and the open finding live in the URL; the server renders both.
 */
export function FindingsView({ orgSlug, findings, more, params, detail, canFix }: Props) {
  const router = useRouter();
  const [openId, setOpenId] = useOptimistic(params.f);
  const [selected, setSelected] = useState(() => Math.max(0, findings.findIndex((f) => f.id === params.f)));
  const [fixState, setFixState] = useState<FixState>({ kind: "idle" });
  const [announcement, setAnnouncement] = useState("");
  const index = Math.min(selected, Math.max(findings.length - 1, 0));

  const navigate = useCallback(
    (next: Partial<FindingsParams>, mode: "push" | "replace" = "push") => {
      const href = findingsHref(orgSlug, { ...params, fix: false, ...next });
      startTransition(() => {
        if (next.f !== undefined) setOpenId(next.f);
        router[mode](href, { scroll: false });
      });
    },
    [orgSlug, params, router, setOpenId],
  );

  const open = useCallback(
    (id: string, fix = false) => {
      setFixState({ kind: "idle" });
      navigate({ f: id, fix });
    },
    [navigate],
  );

  const draftFix = useCallback(
    async (finding: Pick<FindingRow, "id" | "headline" | "fixable" | "status">) => {
      if (!canFix || !finding.fixable || finding.status === "resolved" || finding.status === "accepted_risk") return;
      setFixState({ kind: "sending", action: "draft" });
      try {
        await api(`/api/v1/orgs/${encodeURIComponent(orgSlug)}/findings/${finding.id}/remediations`, { method: "POST", body: {} });
        setFixState({ kind: "idle" });
        setAnnouncement(`Fix requested for “${finding.headline}”.`);
        router.refresh();
      } catch (error) {
        const message = error instanceof ApiError ? error.message : "Couldn't request a fix. Try again.";
        setFixState({ kind: "error", message });
        setAnnouncement(message);
      }
    },
    [canFix, orgSlug, router],
  );

  const decideFix = useCallback(
    async (fix: FixDetail, decision: "approve" | "discard") => {
      setFixState({ kind: "sending", action: decision });
      try {
        await api(`/api/v1/orgs/${encodeURIComponent(orgSlug)}/remediations/${fix.id}/${decision}`, { method: "POST", body: {} });
        setFixState({ kind: "idle" });
        setAnnouncement(decision === "approve" ? "Fix approved. Assay is opening the pull request." : "Fix discarded.");
        router.refresh();
      } catch (error) {
        const message = error instanceof ApiError ? error.message : `Couldn't ${decision} the fix. Try again.`;
        setFixState({ kind: "error", message });
        setAnnouncement(message);
      }
    },
    [orgSlug, router],
  );

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || typing(event.target)) return;
      const drawerOpen = openId !== null;
      if (event.key === "f") {
        const target = drawerOpen ? (detail?.id === openId ? detail : null) : findings[index];
        if (target) {
          event.preventDefault();
          void draftFix(target);
        }
        return;
      }
      if (drawerOpen) return; // the drawer owns the keyboard: Tab, Escape
      if (event.key === "j" || event.key === "k") {
        event.preventDefault();
        setSelected(Math.min(Math.max(index + (event.key === "j" ? 1 : -1), 0), findings.length - 1));
      } else if (event.key === "Enter" && findings[index] && !(event.target instanceof HTMLAnchorElement || event.target instanceof HTMLButtonElement)) {
        event.preventDefault();
        open(findings[index].id);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [detail, draftFix, findings, index, open, openId]);

  useEffect(() => {
    document.querySelector(`[data-finding-index="${index}"]`)?.scrollIntoView?.({ block: "nearest" });
  }, [index]);

  const current = findings[index];
  const systems = new Set(findings.map((f) => systemOf(f.testId))).size;
  const filtered = params.status !== "active" || params.severity.length > 0;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Findings"
        description="What failed, worst first. Each one says why it matters and how to fix it."
        actions={
        <>
          <Field id="filter-status" label="Status" inline className="max-sm:flex-1">
            <Select id="filter-status" value={params.status} onChange={(e) => navigate({ status: e.target.value as FindingsParams["status"], f: null }, "replace")}>
              {STATUS_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field id="filter-severity" label="Severity" inline className="max-sm:flex-1">
            <Select
              id="filter-severity"
              value={params.severity.join(",")}
              onChange={(e) => navigate({ severity: e.target.value ? (e.target.value.split(",") as FindingsParams["severity"]) : [], f: null }, "replace")}
            >
              {SEVERITY_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </Select>
          </Field>
        </>
        }
      />

      {findings.length === 0 ? (
        <EmptyState
          title={filtered ? "No findings match these filters." : "Nothing needs attention."}
          action={
            filtered ? (
              <Button asChild variant="secondary" size="sm">
                <Link href={findingsHref(orgSlug, { status: "active", severity: [], f: null })}>Clear filters</Link>
              </Button>
            ) : null
          }
        >
          {filtered ? "Try a wider status or severity." : "Every check Assay runs is passing, or its findings are resolved."}
        </EmptyState>
      ) : (
        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_25rem]">
          <TableFrame>
            <Table aria-label="Findings">
              <TableHeader>
                <TableRow>
                  <TableHead>Finding</TableHead>
                  <TableHead className="w-28 max-md:hidden">Severity</TableHead>
                  <TableHead className="w-32 max-md:hidden">Status</TableHead>
                  <TableHead numeric className="w-32 max-md:hidden">
                    First seen
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {findings.map((f, i) => (
                  <TableRow key={f.id} data-finding-index={i} data-testid={`finding-${f.id}`} selected={i === index} onClick={() => setSelected(i)} className="cursor-default">
                    <TableCell className="w-full max-w-0 py-3.5">
                      <span className="flex items-center gap-3.5">
                        {systems > 1 ? <SystemMark system={systemOf(f.testId)} /> : null}
                        <span className="flex min-w-0 flex-col gap-0.5">
                          <Link
                            href={findingsHref(orgSlug, { ...params, f: f.id })}
                            scroll={false}
                            onClick={(e) => {
                              if (e.metaKey || e.ctrlKey || e.shiftKey) return;
                              e.preventDefault();
                              setSelected(i);
                              open(f.id);
                            }}
                            className={cn("rounded-sm text-body font-medium underline-offset-4 hover:underline md:truncate", focusRing)}
                          >
                            {f.headline}
                          </Link>
                          <span title={f.resourceRef} className="truncate font-mono text-mono text-ink-muted">
                            {f.explained ? resourceLabel(f.resourceRef) : `Explaining… ${resourceLabel(f.resourceRef)}`}
                          </span>
                          <span className="flex items-center gap-3 pt-1.5 md:hidden">
                            <Severity severity={f.severity} />
                            <Badge tone={STATUS_BADGE[f.status].tone}>{STATUS_BADGE[f.status].label}</Badge>
                          </span>
                        </span>
                      </span>
                    </TableCell>
                    <TableCell className="max-md:hidden">
                      <Severity severity={f.severity} />
                    </TableCell>
                    <TableCell className="max-md:hidden">
                      <Badge tone={STATUS_BADGE[f.status].tone}>{STATUS_BADGE[f.status].label}</Badge>
                    </TableCell>
                    <TableCell numeric className="whitespace-nowrap text-ink-muted max-md:hidden">
                      {formatDate(f.firstSeenAt)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            {more ? <p className="border-t border-line px-5 py-3 text-dense text-ink-muted">Showing the {findings.length} most severe. Narrow the filters to see the rest.</p> : null}
          </TableFrame>
          {current ? <FindingPreview finding={current} canFix={canFix} onOpen={(fix) => open(current.id, fix)} /> : null}
        </div>
      )}

      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>

      <Drawer
        open={openId !== null}
        onOpenChange={(isOpen) => {
          if (!isOpen) navigate({ f: null }, "replace");
        }}
      >
        {openId !== null ? <FindingDrawer detail={detail?.id === openId ? detail : null} startOnFix={params.fix === true} canFix={canFix} fixState={fixState} onDraftFix={() => detail && void draftFix(detail)} onDecide={(fix, decision) => void decideFix(fix, decision)} /> : null}
      </Drawer>
    </div>
  );
}

function Severity({ severity }: { severity: FindingRow["severity"] }) {
  return (
    <span className="flex items-center gap-2 text-dense">
      <SeverityDot severity={severity} />
      <span aria-hidden className="capitalize">
        {severity}
      </span>
    </span>
  );
}
