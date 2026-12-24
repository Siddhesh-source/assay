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

/** A state is a dot and a word, with no box around it; a neutral label is a quiet tag. Only critical colours its text. */
export function Badge({ tone = "neutral", className, children, ...props }: BadgeProps) {
  const toneDot = dot[tone];
  return (
    <span
      data-tone={tone}
      className={cn(
        "inline-flex h-5 items-center gap-1.5 text-dense font-medium whitespace-nowrap",
        tone === "critical" ? "text-critical" : "text-ink",
        tone === "neutral" && "rounded-control bg-ink/6 px-1.5 text-ink-muted",
        className,
      )}
      {...props}
    >
      {toneDot ? <span aria-hidden className={cn("size-1.5 rounded-pill", toneDot)} /> : null}
      {children}
    </span>
  );
}
