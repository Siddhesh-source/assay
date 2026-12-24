"use client";

import { cn, useReducedMotion } from "@assay/ui";
import { useEffect, useRef } from "react";
import { createStone } from "./stone";

type Props = {
  /** Where the words are, so metal there stays faint enough to read over. */
  text: "left" | "top" | "none";
  className?: string;
};

/**
 * A rendered touchstone: slate that catches the light, with metal rubbed across it. Moving a mouse
 * rubs on more, which wears off. Decorative. Without WebGL the slate behind it shows instead.
 */
export function StoneCanvas({ text, className }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const reduced = useReducedMotion();
  useEffect(() => {
    const canvas = ref.current;
    return canvas ? createStone(canvas, { text, reduced }) : undefined;
  }, [text, reduced]);
  return <canvas ref={ref} aria-hidden className={cn("pointer-events-none absolute inset-0 size-full", className)} />;
}
