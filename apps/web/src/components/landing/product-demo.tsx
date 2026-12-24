"use client";

import { Badge, Button, cn, focusRing, formatHash, LogoMark, Proof, SegmentMeter, SeverityDot, SplitDiff, UnifiedDiff } from "@assay/ui";
import { Check, CircleCheck, CircleGauge, Fingerprint, LoaderCircle, TriangleAlert } from "lucide-react";
import { useEffect, useState } from "react";
import { SystemMark, systemOf, type System } from "../system-mark";
import { SAMPLE_DIFF, SAMPLE_FAILING, SAMPLE_RECORDS, SAMPLE_RESOURCES } from "./sample";

const VIEWS = [
  { id: "overview", label: "Overview", icon: CircleGauge },
  { id: "findings", label: "Findings", icon: TriangleAlert },
  { id: "evidence", label: "Evidence", icon: Fingerprint },
] as const;
type View = (typeof VIEWS)[number]["id"];

/** What happens after someone approves the fix. The last step is the fixed state. */
const AFTER = ["Pull request opened", "Merged by your team", "Checking again", "Fixed. The check passes."] as const;
const FOLLOWED = SAMPLE_FAILING[0];

type Props = { /** How many checks each system has. */ systems: { system: System; name: string; count: number }[]; headlines: Record<string, string>; hashes: string[] };

/** A small working copy of the product on made-up data: open the finding, approve the fix, watch it pass. */
export function ProductDemo({ systems, headlines, hashes }: Props) {
  const total = systems.reduce((sum, s) => sum + s.count, 0);
  const [view, setView] = useState<View>("overview");
  const [open, setOpen] = useState<string>(FOLLOWED);
  const [step, setStep] = useState(-1);
  const fixed = step === AFTER.length - 1;
  const failing = SAMPLE_FAILING.filter((id) => !(fixed && id === FOLLOWED));

  useEffect(() => {
    if (step < 0 || fixed) return;
    const timer = setTimeout(() => setStep(step + 1), 1100);
    return () => clearTimeout(timer);
  }, [step, fixed]);

  return (
    <section aria-label="Try Assay with sample data" id="demo" className="scroll-mt-24 overflow-hidden rounded-card border border-stone-line bg-bg text-ink shadow-overlay md:grid md:grid-cols-[13rem_minmax(0,1fr)]">
      <div className="flex flex-col gap-4 bg-rail p-3 max-md:border-b max-md:border-line">
        <p className="flex items-center gap-2.5 px-2 pt-1 text-body font-semibold">
          <LogoMark />
          Northwind
        </p>
        <div role="group" aria-label="Sample screens" className="flex gap-1 md:flex-col">
          {VIEWS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              aria-pressed={view === id}
              onClick={() => setView(id)}
              className={cn("flex h-9 cursor-pointer items-center gap-2.5 rounded-control px-2 text-body text-ink-muted transition-colors hover:text-ink aria-pressed:bg-surface aria-pressed:font-medium aria-pressed:text-ink aria-pressed:shadow-raised max-md:flex-1 max-md:justify-center", focusRing)}
            >
              <Icon aria-hidden strokeWidth={1.5} className={cn("size-4.5 max-sm:hidden", view === id && "text-accent")} />
              {label}
              {id === "findings" ? <span className="ml-auto rounded-control bg-ink/7 px-1.5 text-dense tabular-nums max-md:ml-0">{failing.length}</span> : null}
            </button>
          ))}
        </div>
        <p className="mt-auto px-2 pb-1 text-dense text-ink-muted max-md:hidden">Sample data. Every button here works.</p>
      </div>

      <div className="min-w-0 border-line p-4 sm:p-6 md:min-h-136 md:border-l">
        {view === "overview" ? (
          <div className="flex flex-col gap-4">
            <p className="font-display text-h1">
              {failing.length} of {total} checks need work
            </p>
            <div className="grid overflow-hidden rounded-card border border-line bg-surface shadow-panel lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
              <div className="flex flex-col items-start justify-between gap-6 p-5 sm:p-6">
                <div className="flex flex-col items-start gap-3">
                  {fixed ? <Badge tone="pass">Fixed</Badge> : <Badge tone="critical">High</Badge>}
                  <p className="text-title text-balance">{fixed ? "Public access on the invoices bucket is fixed" : headlines[FOLLOWED]}</p>
                  <p className="text-body text-ink-muted">{fixed ? "Checked again after the merge. The proof is in Evidence." : `Do this next. Found on ${SAMPLE_RESOURCES[FOLLOWED]}.`}</p>
                </div>
                <Button variant="primary" onClick={() => setView(fixed ? "evidence" : "findings")}>
                  {fixed ? "See the proof" : "Open finding"}
                </Button>
              </div>
              <Proof className="flex min-w-0 flex-col gap-3 p-5 sm:p-6">
                <p className="text-body font-semibold">{fixed ? "The change that was merged" : "The proposed change"}</p>
                <UnifiedDiff label="Preview of the sample change" rows={SAMPLE_DIFF} />
              </Proof>
            </div>
            <div role="meter" aria-label="Security controls passing" aria-valuemin={0} aria-valuemax={total} aria-valuenow={total - failing.length} aria-valuetext={`${total - failing.length} of ${total}`} className="flex items-baseline gap-3 pt-2">
              <span className="font-display text-display tabular-nums">
                {total - failing.length}
                <span className="text-ink-muted">/{total}</span>
              </span>
              <span className="text-dense text-ink-muted">checks passing</span>
            </div>
            <ul className="border-t border-line">
              {systems.map(({ system, name, count }) => {
                const passing = count - failing.filter((id) => systemOf(id) === system).length;
                return (
                  <li key={system} className="grid grid-cols-[2rem_minmax(0,1fr)_auto] items-center gap-4 border-b border-line py-3 text-body sm:grid-cols-[2rem_10rem_minmax(0,1fr)_auto]">
                    <SystemMark system={system} />
                    <span className="font-medium">{name}</span>
                    <SegmentMeter label={`${name} checks passing`} value={passing} max={count} className="max-sm:hidden" />
                    <span className="text-dense text-ink-muted tabular-nums">
                      {passing} of {count} passing
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : view === "findings" ? (
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]">
            <div className="flex flex-col gap-4">
              <p className="font-display text-h1">Findings</p>
              <ul className="border-t border-line">
                {SAMPLE_FAILING.map((id) => (
                  <li key={id} className="border-b border-line">
                    <button type="button" aria-pressed={open === id} onClick={() => setOpen(id)} className={cn("flex w-full cursor-pointer items-center gap-3 px-2 py-3 text-left transition-colors hover:bg-ink/3 aria-pressed:bg-accent/7", focusRing)}>
                      <SystemMark system={systemOf(id)} />
                      <span className="min-w-0 flex-1">
                        <span className="block text-body font-medium">{headlines[id]}</span>
                        <span className="block truncate font-mono text-mono text-ink-muted">{SAMPLE_RESOURCES[id]}</span>
                      </span>
                      {fixed && id === FOLLOWED ? <CircleCheck aria-label="Fixed" strokeWidth={1.5} className="size-4.5 text-pass" /> : <SeverityDot severity={id === "AWS-03" ? "medium" : "high"} />}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
            <div className="flex min-w-0 flex-col gap-4 lg:border-l lg:border-line lg:pl-6">
              {open === FOLLOWED ? (
                <>
                  <div className="flex flex-col gap-1.5">
                    <p className="text-h2 font-semibold">Proposed fix</p>
                    <p className="text-body text-ink-muted">Turns on all four public access blocks for the bucket. Nothing else in the file changes.</p>
                  </div>
                  <Proof className="overflow-hidden rounded-card">
                    <SplitDiff label="Sample change to infra/s3.tf" rows={SAMPLE_DIFF} className="border-stone-line" />
                  </Proof>
                  {step < 0 ? (
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <Badge tone="pass">Terraform checks passed</Badge>
                      <Button variant="primary" onClick={() => setStep(0)}>
                        Approve and open PR
                      </Button>
                    </div>
                  ) : (
                    <ol className="flex flex-col gap-2" role="status">
                      {AFTER.slice(0, step + 1).map((label, i) => (
                        <li key={label} className="flex items-center gap-2.5 text-body">
                          {i < step || fixed ? <CircleCheck aria-hidden strokeWidth={1.5} className="size-4.5 text-pass" /> : <LoaderCircle aria-hidden strokeWidth={1.5} className="size-4.5 text-accent motion-safe:animate-spin" />}
                          {label}
                        </li>
                      ))}
                    </ol>
                  )}
                </>
              ) : (
                <div className="flex flex-col items-start gap-3">
                  <p className="text-h2 font-semibold">{headlines[open]}</p>
                  <p className="text-body text-ink-muted">Every finding opens beside the list with what was seen, why it matters and what an auditor looks for.</p>
                  <Button onClick={() => setOpen(FOLLOWED)}>Show the one with a fix</Button>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <p className="font-display text-h1">Evidence</p>
            <ul className="border-t border-line">
              {SAMPLE_RECORDS.map((r, i) => (
                <li key={r.seq} className="grid grid-cols-[1.25rem_2.5rem_minmax(0,1fr)] items-center gap-3 border-b border-line py-3.5 text-body sm:grid-cols-[1.25rem_2.5rem_minmax(0,1fr)_auto]">
                  <Check aria-label="Verified" strokeWidth={2} className="size-4 text-pass" />
                  <span className="font-mono text-mono text-ink-muted">#{r.seq}</span>
                  <span className="truncate">{r.text}</span>
                  <span className="font-mono text-mono text-ink-muted max-sm:hidden">{formatHash(hashes[i] ?? "")}</span>
                </li>
              ))}
            </ul>
            <p className="text-body text-ink-muted">Each record is chained to the one before it. You can try to break the chain further down this page.</p>
          </div>
        )}
      </div>
    </section>
  );
}
