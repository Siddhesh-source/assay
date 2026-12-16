"use client";

import { type ReactNode } from "react";
import { cn } from "./cn";
import { useReducedMotion } from "./use-reduced-motion";

export type RingTone = "accent" | "pass" | "warn" | "critical" | "ink";

export type RingProps = {
  value: number;
  max?: number;
  /** Accessible name, for example "CC6 controls passing". */
  label: string;
  /** Outer size in px. */
  size?: number;
  strokeWidth?: number;
  tone?: RingTone;
  /** Centre content. Defaults to the percentage. */
  children?: ReactNode;
  className?: string;
};

const stroke: Record<RingTone, string> = {
  accent: "stroke-accent",
  pass: "stroke-pass",
  warn: "stroke-warn",
  critical: "stroke-critical",
  ink: "stroke-ink",
};

export function ringGeometry(value: number, max: number, size: number, strokeWidth: number) {
  const safeMax = max > 0 ? max : 1;
  const fraction = Math.min(Math.max(value / safeMax, 0), 1);
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  return { fraction, radius, circumference, offset: circumference * (1 - fraction) };
}

/**
 * SVG progress ring. On a value change the arc settles to its new length with the
 * settle spring; with prefers-reduced-motion the arc fades in at its new length instead.
 */
export function Ring({ value, max = 100, label, size = 56, strokeWidth = 4, tone = "accent", children, className }: RingProps) {
  const reduced = useReducedMotion();
  const { fraction, radius, circumference, offset } = ringGeometry(value, max, size, strokeWidth);
  const percent = Math.round(fraction * 100);
  const centre = size / 2;

  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={Math.min(Math.max(value, 0), max)}
      aria-valuetext={`${percent}%`}
      className={cn("relative inline-grid shrink-0 place-items-center", className)}
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden className="-rotate-90">
        <circle cx={centre} cy={centre} r={radius} fill="none" strokeWidth={strokeWidth} className="stroke-line" />
        <circle
          // Reduced motion: remount at the new length so the fade replays; no movement.
          key={reduced ? `arc-${offset}` : "arc"}
          data-testid="ring-arc"
          cx={centre}
          cy={centre}
          r={radius}
          fill="none"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className={cn(
            stroke[tone],
            reduced
              ? "animate-fade-in"
              : "transition-[stroke-dashoffset] duration-(--motion-settle-duration) ease-settle motion-reduce:transition-none",
          )}
        />
      </svg>
      <span className="absolute inset-0 grid place-items-center text-dense font-medium tabular-nums text-ink">
        {children ?? `${percent}%`}
      </span>
    </div>
  );
}
