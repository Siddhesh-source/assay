"use client";

import { cn } from "@assay/ui";
import type { TrendDay } from "@assay/views";
import { useState, type PointerEvent } from "react";

const dayFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const label = (day: string) => dayFormat.format(new Date(`${day}T00:00:00Z`));

/** Points as percentages of the plot: x by day, y by share passing. Days before the first run are left out. */
export function trendPoints(trend: TrendDay[]): { x: number; y: number; day: TrendDay }[] {
  const step = trend.length > 1 ? 100 / (trend.length - 1) : 0;
  return trend.flatMap((day, i) => (day.total === 0 ? [] : [{ x: i * step, y: 100 - (day.passing / day.total) * 100, day }]));
}

/** Share of checks passing each day. Point at a day to read it; the same numbers are in a table for screen readers. */
export function TrendChart({ trend, className }: { trend: TrendDay[]; className?: string }) {
  const [at, setAt] = useState<number | null>(null);
  const points = trendPoints(trend);
  const last = points.at(-1);
  const first = trend[0];
  if (!last || !first) return null;
  const shown = at === null ? null : points[at];
  const line = points.map((p) => `${p.x},${p.y}`).join(" ");

  function follow(e: PointerEvent<HTMLDivElement>) {
    const box = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - box.left) / box.width) * 100;
    setAt(points.reduce((best, p, i) => (Math.abs(p.x - x) < Math.abs((points[best]?.x ?? 0) - x) ? i : best), 0));
  }

  return (
    <figure className={cn("min-w-0", className)}>
      <div aria-hidden className="relative ml-10 h-20" onPointerMove={follow} onPointerLeave={() => setAt(null)}>
        {["100%", "50%", "0%"].map((mark, i) => (
          <span key={mark} className="absolute -left-10 w-8 -translate-y-1/2 text-right text-dense text-ink-muted tabular-nums" style={{ top: `${i * 50}%` }}>
            {mark}
          </span>
        ))}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
          {[0, 50, 100].map((y) => (
            <line key={y} x1={0} x2={100} y1={y} y2={y} strokeWidth={1} vectorEffect="non-scaling-stroke" className="stroke-line" />
          ))}
          <polygon points={`${points[0]?.x ?? 0},100 ${line} ${last.x},100`} className="fill-accent/10" />
          <polyline points={line} fill="none" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" className="stroke-accent" />
          {shown ? <line x1={shown.x} x2={shown.x} y1={0} y2={100} strokeWidth={1} vectorEffect="non-scaling-stroke" className="stroke-line-strong" /> : null}
        </svg>
        <Dot point={shown ?? last} />
        {shown ? (
          <p className={cn("pointer-events-none absolute -top-9 z-10 rounded-control border border-line-strong bg-surface px-2.5 py-1 text-dense whitespace-nowrap tabular-nums shadow-overlay", shown.x > 70 ? "-translate-x-full" : shown.x > 30 && "-translate-x-1/2")} style={{ left: `${shown.x}%` }}>
            <span className="font-medium">
              {shown.day.passing} of {shown.day.total}
            </span>{" "}
            <span className="text-ink-muted">{label(shown.day.day)}</span>
          </p>
        ) : null}
      </div>
      <p aria-hidden className="ml-10 flex justify-between pt-2 text-dense text-ink-muted">
        <span>{label(first.day)}</span>
        <span>Today</span>
      </p>
      <table className="sr-only">
        <caption>Checks passing, last {trend.length} days</caption>
        <tbody>
          {points.map(({ day }) => (
            <tr key={day.day}>
              <th scope="row">{label(day.day)}</th>
              <td>
                {day.passing} of {day.total}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}

function Dot({ point }: { point: { x: number; y: number } }) {
  return <span className="absolute size-2.5 -translate-1/2 rounded-full border-2 border-surface bg-accent" style={{ left: `${point.x}%`, top: `${point.y}%` }} />;
}
