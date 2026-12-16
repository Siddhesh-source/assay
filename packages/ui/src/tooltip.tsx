"use client";

import { Tooltip as RadixTooltip } from "radix-ui";
import { type ReactElement, type ReactNode } from "react";
import { cn } from "./cn";
import { usePortalContainer } from "./theme-scope";

export type TooltipProps = {
  /** What the tooltip says. Keep it to one short line. */
  content: ReactNode;
  /** The trigger: a single focusable element. */
  children: ReactElement;
  side?: "top" | "right" | "bottom" | "left";
  /** Delay before opening, in ms. */
  delay?: number;
  className?: string;
};

/** Hover or focus hint. Never put the only copy of important information here. */
export function Tooltip({ content, children, side = "top", delay = 300, className }: TooltipProps) {
  const container = usePortalContainer();
  return (
    <RadixTooltip.Provider delayDuration={delay}>
      <RadixTooltip.Root>
        <RadixTooltip.Trigger asChild>{children}</RadixTooltip.Trigger>
        <RadixTooltip.Portal container={container}>
          <RadixTooltip.Content
            side={side}
            sideOffset={6}
            collisionPadding={8}
            className={cn(
              "z-50 max-w-64 rounded-control border border-line bg-surface px-2 py-1 text-dense text-ink shadow-overlay",
              "data-[state=delayed-open]:animate-pop-in data-[state=instant-open]:animate-pop-in",
              "motion-reduce:data-[state=delayed-open]:animate-fade-in motion-reduce:data-[state=instant-open]:animate-fade-in",
              className,
            )}
          >
            {content}
          </RadixTooltip.Content>
        </RadixTooltip.Portal>
      </RadixTooltip.Root>
    </RadixTooltip.Provider>
  );
}
