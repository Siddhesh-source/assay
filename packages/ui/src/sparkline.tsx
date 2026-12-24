import { cn } from "./cn";

export type SparklineTone = "ink" | "muted" | "pass" | "critical";

export type SparklineProps = {
  /** Values from 0 to 1, oldest first; null is a gap (nothing measured that day). */
  values: (number | null)[];
  /** What the line shows, for example "Access controls passing, last 14 days". */
  label: string;
  width?: number;
  height?: number;
  tone?: SparklineTone;
  className?: string;
};

const strokeClass: Record<SparklineTone, string> = { ink: "stroke-ink", muted: "stroke-ink-muted", pass: "stroke-pass", critical: "stroke-critical" };
const fillClass: Record<SparklineTone, string> = { ink: "fill-ink", muted: "fill-ink-muted", pass: "fill-pass", critical: "fill-critical" };

const percent = (v: number) => `${Math.round(v * 100)}%`;

/** Plain-words summary for screen readers: first and latest measured values. */
export function sparklineSummary(label: string, values: (number | null)[]): string {
  const measured = values.filter((v): v is number => v !== null);
  const first = measured[0];
  const last = measured.at(-1);
  if (first === undefined || last === undefined) return `${label}: no data yet`;
  return first === last ? `${label}: ${percent(last)} throughout` : `${label}: ${percent(first)} to ${percent(last)}`;
}

/** Runs of consecutive measured points, as SVG polyline point lists. Gaps break the line. */
export function sparklineSegments(values: (number | null)[], width: number, height: number, pad = 2): string[] {
  const step = values.length > 1 ? (width - pad * 2) / (values.length - 1) : 0;
  const y = (v: number) => pad + (1 - Math.min(Math.max(v, 0), 1)) * (height - pad * 2);
  const segments: string[] = [];
  let current: string[] = [];
  values.forEach((v, i) => {
    if (v === null) {
      if (current.length) segments.push(current.join(" "));
      current = [];
      return;
    }
    current.push(`${(pad + i * step).toFixed(1)},${y(v).toFixed(1)}`);
  });
  if (current.length) segments.push(current.join(" "));
  return segments;
}

/**
 * Hand-built SVG trend line (TDD "Charts": no chart library). Static: nothing animates, so reduced
 * motion needs nothing. The latest measured point gets a dot.
 */
export function Sparkline({ values, label, width = 112, height = 24, tone = "muted", className }: SparklineProps) {
  const segments = sparklineSegments(values, width, height);
  const lastSegment = segments.at(-1);
  const lastPoint = lastSegment?.split(" ").at(-1)?.split(",").map(Number);
  return (
    <svg role="img" aria-label={sparklineSummary(label, values)} width={width} height={height} viewBox={`0 0 ${width} ${height}`} className={cn("shrink-0 overflow-visible", className)}>
      <line x1={0} x2={width} y1={height - 1} y2={height - 1} strokeWidth={1} className="stroke-line" />
      {segments.filter((points) => points.includes(" ")).map((points) => {
        const [first, last] = [points.split(",")[0], points.split(" ").at(-1)?.split(",")[0]];
        return <polygon key={`area-${points}`} points={`${first},${height - 1} ${points} ${last},${height - 1}`} className={cn(fillClass[tone], "opacity-10")} />;
      })}
      {segments.map((points) =>
        points.includes(" ") ? (
          <polyline key={points} points={points} fill="none" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" className={strokeClass[tone]} />
        ) : null,
      )}
      {lastPoint && lastPoint.length === 2 ? <circle data-testid="sparkline-last" cx={lastPoint[0]} cy={lastPoint[1]} r={2} className={fillClass[tone]} /> : null}
    </svg>
  );
}
