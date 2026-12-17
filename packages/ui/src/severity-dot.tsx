import { cn } from "./cn";

export type Severity = "critical" | "high" | "medium" | "low";

export type SeverityDotProps = { severity: Severity; className?: string };

/**
 * Severity as a dot plus an accessible name. Only critical and high, the levels that need action,
 * use the critical colour: filled for critical, an outline for high. Medium and low stay quiet ink.
 */
const style: Record<Severity, string> = {
  critical: "bg-critical",
  high: "border-[1.5px] border-critical",
  medium: "bg-ink-muted",
  low: "border-[1.5px] border-ink-muted",
};

const name: Record<Severity, string> = { critical: "Critical", high: "High", medium: "Medium", low: "Low" };

export function SeverityDot({ severity, className }: SeverityDotProps) {
  return (
    <span role="img" aria-label={`${name[severity]} severity`} data-severity={severity} className={cn("inline-block size-2 shrink-0 rounded-full", style[severity], className)} />
  );
}
