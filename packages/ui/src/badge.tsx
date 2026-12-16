import { type ComponentPropsWithRef } from "react";
import { cn } from "./cn";

export type BadgeTone = "neutral" | "accent" | "pass" | "warn" | "critical";

export type BadgeProps = ComponentPropsWithRef<"span"> & { tone?: BadgeTone };

const dot: Record<BadgeTone, string | null> = {
  neutral: null,
  accent: "bg-accent",
  pass: "bg-pass",
  warn: "bg-warn",
  critical: "bg-critical",
};

/** State is carried by a dot, not a fill; only critical colours its text (TDD: colour is for action). */
export function Badge({ tone = "neutral", className, children, ...props }: BadgeProps) {
  const toneDot = dot[tone];
  return (
    <span
      data-tone={tone}
      className={cn(
        "inline-flex h-5 items-center gap-1.5 rounded-pill border bg-surface px-2 text-dense font-medium whitespace-nowrap",
        tone === "critical" ? "border-critical/40 text-critical" : "border-line text-ink",
        tone === "neutral" && "text-ink-muted",
        className,
      )}
      {...props}
    >
      {toneDot ? <span aria-hidden className={cn("size-1.5 rounded-pill", toneDot)} /> : null}
      {children}
    </span>
  );
}
