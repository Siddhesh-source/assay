import { type ReactNode } from "react";
import { cn } from "./cn";

export type SegmentMeterProps = {
  value: number;
  /** One segment each. Over 24 the bar is drawn as one length instead of slivers. */
  max: number;
  /** Accessible name, for example "Security controls passing". */
  label: string;
  /** `ink` when a filled segment isn't good news, such as open findings. */
  tone?: "accent" | "ink";
  /** Shown with the bar; part of the meter. */
  children?: ReactNode;
  className?: string;
};

const MOST_SEGMENTS = 24;

/** A count out of a total as countable segments: five of eight checks is five filled marks and three empty. */
export function SegmentMeter({ value, max, label, tone = "accent", children, className }: SegmentMeterProps) {
  const filled = Math.min(Math.max(value, 0), max);
  const fill = tone === "ink" ? "bg-ink" : "bg-accent";
  const countable = max <= MOST_SEGMENTS;
  return (
    <div role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={filled} aria-valuetext={`${filled} of ${max}`} className={cn("flex flex-col gap-2", className)}>
      {children}
      <div aria-hidden className="flex h-2 gap-0.5">
        {countable ? (
          Array.from({ length: Math.max(max, 1) }, (_, i) => <span key={i} data-filled={i < filled} className={cn("h-full flex-1 rounded-xs", i < filled ? fill : "bg-ink/10")} />)
        ) : (
          <span className="h-full w-full overflow-hidden rounded-xs bg-ink/10">
            <span className={cn("block h-full", fill)} style={{ width: `${(filled / max) * 100}%` }} />
          </span>
        )}
      </div>
    </div>
  );
}
