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

const tint: Record<BadgeTone, string> = {
  neutral: "bg-ink/6 text-ink-muted",
  accent: "bg-accent/11 text-accent",
  pass: "bg-pass/11 text-pass",
  warn: "bg-warn/12 text-warn",
  critical: "bg-critical/10 text-critical",
};

/** A state is a dot and a word on a tint of its colour; a neutral label has no dot. */
export function Badge({ tone = "neutral", className, children, ...props }: BadgeProps) {
  const toneDot = dot[tone];
  return (
    <span
      data-tone={tone}
      className={cn(
        "inline-flex h-6 items-center gap-1.5 rounded-pill px-2.5 text-dense font-medium whitespace-nowrap",
        tint[tone],
        className,
      )}
      {...props}
    >
      {toneDot ? <span aria-hidden className={cn("size-1.5 rounded-pill", toneDot)} /> : null}
      {children}
    </span>
  );
}
