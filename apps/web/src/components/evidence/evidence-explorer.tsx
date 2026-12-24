"use client";

import { Badge, Button, cn, Drawer, EmptyState, Field, focusRing, HashChip, Input, Select, Table, TableBody, TableCell, TableFrame, TableHead, TableHeader, TableRow } from "@assay/ui";
import type { EvidenceRecord } from "@assay/views";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { startTransition, useOptimistic, type ReactNode } from "react";
import { evidenceHref, isFiltered, type EvidenceParams } from "../../lib/evidence-href";
import { formatDateTime } from "../../lib/format";
import { PayloadDrawer } from "./payload-drawer";
import { RUN_STATUS } from "./status";

type Props = {
  orgSlug: string;
  /** /<org>/evidence in the app, /audit/<org>/evidence in the portal. */
  basePath: string;
  records: EvidenceRecord[];
  next: string | null;
  params: EvidenceParams;
  criteria: readonly string[];
  tests: readonly { id: string; title: string }[];
  /** Export buttons and the like, shown beside the filters. */
  actions?: ReactNode;
};

/** The chain beside the table and the open record both show the previous hash, so narrow screens drop the column. */
const WIDE = "hidden 2xl:table-cell";

/**
 * The evidence explorer (TDD T12): every ledger record, newest first, filtered by control, test
 * and date range, with both hashes. Filters, the page and the open record live in the URL.
 */
export function EvidenceExplorer({ orgSlug, basePath, records, next, params, criteria, tests, actions }: Props) {
  const router = useRouter();
  const [openId, setOpenId] = useOptimistic(params.r);
  const href = (p: Partial<EvidenceParams>) => evidenceHref(basePath, { ...params, ...p });
  const go = (p: Partial<EvidenceParams>, mode: "push" | "replace" = "replace") =>
    startTransition(() => {
      if (p.r !== undefined) setOpenId(p.r);
      router[mode](href(p), { scroll: false });
    });
  // A new filter starts from the newest record again.
  const filter = (p: Partial<EvidenceParams>) => go({ ...p, before: null, r: null });
  const filtered = isFiltered(params);

  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-2 items-end gap-3 md:flex md:flex-wrap">
        <Field id="evidence-criterion" label="Control" className="max-md:col-span-2 md:w-34">
          <Select id="evidence-criterion" value={params.criterion ?? ""} onChange={(e) => filter({ criterion: e.target.value || null })}>
            <option value="">Any control</option>
            {criteria.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </Select>
        </Field>
        <Field id="evidence-test" label="Test" className="min-w-0 max-md:col-span-2 md:min-w-48 md:flex-1">
          <Select id="evidence-test" value={params.test ?? ""} onChange={(e) => filter({ test: e.target.value || null })}>
            <option value="">Any test</option>
            {tests.map((t) => (
              <option key={t.id} value={t.id}>
                {t.id} · {t.title}
              </option>
            ))}
          </Select>
        </Field>
        <Field id="evidence-from" label="From" className="min-w-0 md:w-37">
          <Input id="evidence-from" type="date" value={params.from ?? ""} max={params.to ?? undefined} onChange={(e) => filter({ from: e.target.value || null })} />
        </Field>
        <Field id="evidence-to" label="To" className="min-w-0 md:w-37">
          <Input id="evidence-to" type="date" value={params.to ?? ""} min={params.from ?? undefined} onChange={(e) => filter({ to: e.target.value || null })} />
        </Field>
        {actions ? <div className="flex max-md:col-span-2 md:w-full">{actions}</div> : null}
      </div>

      {records.length === 0 ? (
        <EmptyState
          title={filtered ? "No records match these filters." : params.before ? "No older records." : "No evidence yet."}
          action={
            filtered || params.before ? (
              <Button asChild variant="secondary" size="sm">
                <Link href={evidenceHref(basePath, { criterion: null, test: null, from: null, to: null, before: null, r: null })}>Show all records</Link>
              </Button>
            ) : null
          }
        >
          {filtered ? "Try another control, test or a wider date range." : "Each test run adds a hash-chained record here. Connect an integration and the first run writes one."}
        </EmptyState>
      ) : (
        <TableFrame>
          <Table aria-label="Evidence records">
            <TableHeader>
              <TableRow>
                <TableHead className="w-20">Seq</TableHead>
                <TableHead>Test</TableHead>
                <TableHead>Result</TableHead>
                <TableHead className="max-md:hidden">Hash</TableHead>
                <TableHead className={WIDE}>Previous hash</TableHead>
                <TableHead numeric className="max-md:hidden">
                  Recorded
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {records.map((r) => (
                <TableRow key={r.id} data-testid={`record-${r.seq}`}>
                  <TableCell className="font-mono text-mono tabular-nums">
                    <Link
                      href={href({ r: r.id })}
                      scroll={false}
                      aria-label={`Open record ${r.seq}`}
                      onClick={(e) => {
                        if (e.metaKey || e.ctrlKey || e.shiftKey) return;
                        e.preventDefault();
                        go({ r: r.id }, "push");
                      }}
                      className={cn("inline-flex min-h-8 items-center rounded-sm font-medium underline-offset-4 hover:underline", focusRing)}
                    >
                      #{r.seq}
                    </Link>
                  </TableCell>
                  <TableCell className="w-full max-w-0">
                    <span className="block truncate font-medium">{r.testTitle}</span>
                    <span className="block truncate text-ink-muted">
                      <span className="font-mono text-mono">{r.testId}</span>
                      <span className="md:hidden">, {formatDateTime(r.recordedAt)}</span>
                    </span>
                  </TableCell>
                  <TableCell>
                    <Badge tone={RUN_STATUS[r.status].tone}>{RUN_STATUS[r.status].label}</Badge>
                  </TableCell>
                  <TableCell className="max-md:hidden">
                    <HashChip hash={r.hash} label={`Record ${r.seq} hash`} />
                  </TableCell>
                  <TableCell className={WIDE}>
                    <HashChip hash={r.prevHash} label={`Record ${r.seq} previous hash`} />
                  </TableCell>
                  <TableCell numeric className="whitespace-nowrap text-ink-muted max-md:hidden">
                    {formatDateTime(r.recordedAt)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {next || params.before ? (
            <nav aria-label="Evidence pages" className="flex justify-between border-t border-line px-5 py-3 text-dense font-medium">
              {params.before ? (
                <Link className="text-accent hover:underline" href={href({ before: null, r: null })}>
                  Newest records
                </Link>
              ) : (
                <span />
              )}
              {next ? (
                <Link className="text-accent hover:underline" href={href({ before: next, r: null })}>
                  Older records
                </Link>
              ) : null}
            </nav>
          ) : null}
        </TableFrame>
      )}

      <Drawer open={openId !== null} onOpenChange={(open) => (open ? null : go({ r: null }))} modal={false}>
        {openId ? <PayloadDrawer key={openId} orgSlug={orgSlug} recordId={openId} /> : null}
      </Drawer>
    </div>
  );
}
