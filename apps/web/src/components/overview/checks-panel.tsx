import { Card, cn, focusRing } from "@assay/ui";
import type { CheckLine, Readiness } from "@assay/views";
import { Check, CircleAlert, X } from "lucide-react";
import Link from "next/link";
import { TrendChart } from "./trend-chart";

/** A Type II observation window is commonly 90 days. */
export const EVIDENCE_WINDOW_DAYS = 90;
const MOST_CHECKS = 8;

type Props = { readiness: Readiness; /** Where a failing check's finding opens, by check. */ findingHref: Record<string, string> };

/** How ready the organisation is: the figure, its last two weeks, and every check by name. */
export function ChecksPanel({ readiness: r, findingHref }: Props) {
  // Everything that needs work is listed, however many; passing checks fill what's left.
  const work = r.checks.filter((c) => c.status !== "pass");
  const listed = [...work, ...r.checks.filter((c) => c.status === "pass").slice(0, Math.max(MOST_CHECKS - work.length, 0))];
  const more = r.checks.length - listed.length;
  const days = Math.min(r.evidenceDays, EVIDENCE_WINDOW_DAYS);
  return (
    <Card role="region" aria-label="Checks" className="flex flex-col">
      <div className="grid items-end gap-x-10 gap-y-5 px-5 pt-6 pb-5 sm:grid-cols-[auto_minmax(0,1fr)] sm:px-7">
        <div role="meter" aria-label="Security controls passing" aria-valuemin={0} aria-valuemax={r.controls.total} aria-valuenow={r.controls.passing} aria-valuetext={`${r.controls.passing} of ${r.controls.total}`}>
          <p className="font-display text-figure tabular-nums">
            {r.controls.passing}
            <span className="text-ink-muted">/{r.controls.total}</span>
          </p>
          <p className="pt-2 text-dense text-ink-muted">checks passing</p>
        </div>
        <TrendChart trend={r.trend} />
      </div>
      <ul aria-label="Every check" className="grid gap-x-10 px-5 pb-3 sm:grid-cols-2 sm:px-7">
        {listed.map((c) => (
          <CheckRow key={c.id} check={c} href={c.status === "fail" ? findingHref[c.id] : undefined} />
        ))}
      </ul>
      {more > 0 ? <p className="border-t border-line px-5 py-3 text-dense text-ink-muted sm:mx-7 sm:px-0">and {more} more passing</p> : null}
      <dl className="mt-auto grid rounded-b-card border-t border-line bg-band text-dense max-sm:divide-y max-sm:divide-line sm:grid-cols-4 sm:divide-x sm:divide-line">
        {r.families.map((f) => (
          <div key={f.id} className="flex justify-between gap-x-3 px-5 py-3 sm:flex-col sm:first:pl-7">
            <dt className="text-ink-muted">{f.name}</dt>
            <dd className="font-medium tabular-nums">{f.total === 0 ? "No checks yet" : `${f.passing} of ${f.total}`}</dd>
          </div>
        ))}
        <div className="flex justify-between gap-x-3 px-5 py-3 sm:flex-col">
          <dt className="text-ink-muted">Evidence</dt>
          <dd className="font-medium tabular-nums">
            <span role="meter" aria-label="Days of continuous evidence" aria-valuemin={0} aria-valuemax={EVIDENCE_WINDOW_DAYS} aria-valuenow={days} aria-valuetext={`${days} of ${EVIDENCE_WINDOW_DAYS}`}>
              {r.evidenceDays} {r.evidenceDays === 1 ? "day" : "days"} in a row
            </span>
          </dd>
        </div>
      </dl>
    </Card>
  );
}

const MARK = {
  pass: { icon: Check, word: "Passing", className: "bg-pass/12 text-pass" },
  fail: { icon: X, word: "Failing", className: "bg-critical/12 text-critical" },
  error: { icon: CircleAlert, word: "Couldn't run", className: "bg-warn/12 text-warn" },
} as const;

function CheckRow({ check, href }: { check: CheckLine; href: string | undefined }) {
  const mark = MARK[check.status];
  return (
    <li className="flex min-h-10 items-center gap-3 border-t border-line py-2 text-dense">
      <span className={cn("flex size-5 shrink-0 items-center justify-center rounded-full", mark.className)}>
        <mark.icon role="img" aria-label={mark.word} strokeWidth={2.5} className="size-3" />
      </span>
      {href ? (
        <Link href={href} className={cn("min-w-0 font-medium text-pretty underline-offset-4 hover:underline", focusRing)}>
          {check.title}
        </Link>
      ) : (
        <span className={cn("min-w-0 text-pretty", check.status === "pass" ? "text-ink-muted" : "font-medium")}>{check.title}</span>
      )}
      {check.total > 1 && check.failing > 0 ? (
        <span className="ml-auto shrink-0 text-ink-muted tabular-nums">
          {check.failing} of {check.total}
        </span>
      ) : null}
    </li>
  );
}
