"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "./cn";
import { useReducedMotion } from "./use-reduced-motion";

export type CountUpProps = { value: number; className?: string };

const DURATION_MS = 900; // the "moment" token

/**
 * A number that ticks to its new value when it changes, in tabular figures so nothing shifts.
 * Screen readers get the final value only; with prefers-reduced-motion it changes at once.
 */
export function CountUp({ value, className }: CountUpProps) {
  const reduced = useReducedMotion();
  const from = useRef(value);
  const [shown, setShown] = useState(value);

  useEffect(() => {
    const start = from.current;
    if (start === value) return;
    if (reduced) {
      from.current = value;
      return;
    }
    let began: number | null = null;
    let frame = requestAnimationFrame(function tick(now) {
      began ??= now;
      const t = Math.min((now - began) / DURATION_MS, 1);
      const next = Math.round(start + (value - start) * (1 - (1 - t) ** 3));
      from.current = next;
      setShown(next);
      if (t < 1) frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [value, reduced]);

  return (
    <span className={cn("tabular-nums", className)}>
      <span aria-hidden>{reduced ? value : shown}</span>
      <span className="sr-only">{value}</span>
    </span>
  );
}
