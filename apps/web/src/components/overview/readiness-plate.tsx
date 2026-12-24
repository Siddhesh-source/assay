import { Streak } from "@assay/ui";
import type { ReactNode } from "react";

type Props = { passing: number; total: number; urgentOpen: number; openFindings: number; evidenceDays: number };

/** The evidence bar's full length: a Type II observation window is commonly 90 days. */
export const EVIDENCE_WINDOW_DAYS = 90;
const MOST_STREAKS = 24;

/** The state of everything, read off the stone: one streak per check, bright when it passes. */
export function ReadinessPlate({ passing, total, urgentOpen, openFindings, evidenceDays }: Props) {
  const drawn = Math.min(total, MOST_STREAKS);
  const bright = total === 0 ? 0 : Math.round((passing / total) * drawn);
  return (
    <section aria-label="Readiness" className="stone-surface grid overflow-hidden rounded-card text-on-stone shadow-panel lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
      <div role="meter" aria-label="Security controls passing" aria-valuemin={0} aria-valuemax={total} aria-valuenow={passing} aria-valuetext={`${passing} of ${total}`} className="flex flex-col justify-between gap-8 p-6 sm:p-7">
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-1">
          <p className="font-display text-display-xl tabular-nums">
            {passing}
            <span className="text-on-stone-muted">/{total}</span>
          </p>
          <p className="text-dense text-on-stone-muted">{total === 0 ? "No checks with a result yet." : "checks pass on their latest run"}</p>
        </div>
        <div aria-hidden className="grid gap-x-2 gap-y-1" style={{ gridTemplateColumns: `repeat(${Math.max(Math.min(drawn, 9), 1)}, minmax(0, 1fr))` }}>
          {Array.from({ length: drawn }, (_, i) => (
            <Streak key={i} short seed={i * 7 + 2} tone={i < bright ? "metal" : "empty"} className="h-6 motion-safe:animate-rub" />
          ))}
        </div>
      </div>
      <div className="grid border-stone-line max-lg:grid-cols-2 max-lg:divide-x max-lg:divide-stone-line max-lg:border-t lg:grid-rows-2 lg:divide-y lg:divide-stone-line lg:border-l">
        <Reading label="Open critical or high findings" value={urgentOpen} max={openFindings} note={openFindings === 0 ? "No open findings." : `${urgentOpen} of ${openFindings} open findings.`}>
          Critical or high
        </Reading>
        <Reading label="Days of continuous evidence" value={Math.min(evidenceDays, EVIDENCE_WINDOW_DAYS)} max={EVIDENCE_WINDOW_DAYS} note={`Of a ${EVIDENCE_WINDOW_DAYS}-day observation window.`}>
          Days of evidence
        </Reading>
      </div>
    </section>
  );
}

function Reading({ label, value, max, note, children }: { label: string; value: number; max: number; note: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 p-5 max-sm:flex-col max-sm:items-start sm:px-7">
      <div className="flex flex-col gap-0.5">
        <span className="text-body font-medium">{children}</span>
        <span className="text-dense text-on-stone-muted">{note}</span>
      </div>
      <div role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={value} aria-valuetext={`${value} of ${max}`} className="font-display text-display tabular-nums">
        {value}
      </div>
    </div>
  );
}
