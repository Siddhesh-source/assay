"use client";

import { Badge, Button, Card, Drawer, Field, Kbd, Select, SeverityDot, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, type BadgeTone } from "@assay/ui";
import type { FindingDetail, FindingRow, FixDetail } from "@assay/views";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { startTransition, useCallback, useEffect, useOptimistic, useState } from "react";
import { ApiError, api } from "../../lib/client/api";
import { formatDate } from "../../lib/format";
import { findingsHref, SEVERITY_OPTIONS, STATUS_OPTIONS, type FindingsParams } from "../../lib/findings-params";
import { FindingDrawer, type FixState } from "./finding-drawer";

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

const STATUS_BADGE: Record<FindingRow["status"], { label: string; tone: BadgeTone }> = {
  open: { label: "Open", tone: "neutral" },
  fix_proposed: { label: "Fix proposed", tone: "accent" },
  resolved: { label: "Resolved", tone: "pass" },
  accepted_risk: { label: "Risk accepted", tone: "neutral" },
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
      const href = findingsHref(orgSlug, { ...params, ...next });
      startTransition(() => {
        if (next.f !== undefined) setOpenId(next.f);
        router[mode](href, { scroll: false });
      });
    },
    [orgSlug, params, router, setOpenId],
  );

  const open = useCallback(
    (id: string) => {
      setFixState({ kind: "idle" });
      navigate({ f: id });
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

  const filtered = params.status !== "active" || params.severity.length > 0;

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-h1 font-semibold">Findings</h1>
          <p className="text-dense text-ink-muted">
            <Kbd>j</Kbd> <Kbd>k</Kbd> to move, <Kbd>Enter</Kbd> to open, <Kbd>f</Kbd> to draft a fix.
          </p>
        </div>
        <div className="flex gap-3">
          <Field id="filter-status" label="Status" className="w-44">
            <Select id="filter-status" value={params.status} onChange={(e) => navigate({ status: e.target.value as FindingsParams["status"], f: null }, "replace")}>
              {STATUS_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field id="filter-severity" label="Severity" className="w-44">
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
        </div>
      </header>

      {findings.length === 0 ? (
        <Card className="flex flex-col items-start gap-3 px-6 py-8">
          <p className="text-body font-medium">{filtered ? "No findings match these filters." : "Nothing needs attention."}</p>
          <p className="text-body text-ink-muted">{filtered ? "Try a wider status or severity." : "Every check Assay runs is passing, or its findings are resolved."}</p>
          {filtered ? (
            <Button asChild variant="secondary" size="sm">
              <Link href={findingsHref(orgSlug, { status: "active", severity: [], f: null })}>Clear filters</Link>
            </Button>
          ) : null}
        </Card>
      ) : (
        <Card>
          <Table aria-label="Findings">
            <TableHeader>
              <TableRow>
                <TableHead className="w-10">
                  <span className="sr-only">Severity</span>
                </TableHead>
                <TableHead>Finding</TableHead>
                <TableHead>Resource</TableHead>
                <TableHead>First seen</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {findings.map((f, i) => (
                <TableRow key={f.id} data-finding-index={i} data-testid={`finding-${f.id}`} selected={i === index} onClick={() => setSelected(i)}>
                  <TableCell>
                    <SeverityDot severity={f.severity} />
                  </TableCell>
                  <TableCell className="max-w-96">
                    <Link
                      href={findingsHref(orgSlug, { ...params, f: f.id })}
                      scroll={false}
                      onClick={(e) => {
                        if (e.metaKey || e.ctrlKey || e.shiftKey) return;
                        e.preventDefault();
                        setSelected(i);
                        open(f.id);
                      }}
                      className="block truncate font-medium hover:underline"
                    >
                      {f.headline}
                    </Link>
                    {f.explained ? null : <span className="text-dense text-ink-muted">Explaining… · {f.testId}</span>}
                  </TableCell>
                  <TableCell className="max-w-72 truncate font-mono text-mono text-ink-muted">{f.resourceRef}</TableCell>
                  <TableCell className="whitespace-nowrap text-ink-muted tabular-nums">{formatDate(f.firstSeenAt)}</TableCell>
                  <TableCell>
                    <Badge tone={STATUS_BADGE[f.status].tone}>{STATUS_BADGE[f.status].label}</Badge>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {more ? <p className="border-t border-line px-3 py-2 text-dense text-ink-muted">Showing the {findings.length} most severe. Narrow the filters to see the rest.</p> : null}
        </Card>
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
        {openId !== null ? <FindingDrawer detail={detail?.id === openId ? detail : null} canFix={canFix} fixState={fixState} onDraftFix={() => detail && void draftFix(detail)} onDecide={(fix, decision) => void decideFix(fix, decision)} /> : null}
      </Drawer>
    </div>
  );
}
