"use client";

import { createContext, useContext, useState, type ComponentPropsWithRef } from "react";
import { cn } from "./cn";

export type Theme = "light" | "dark";

const PortalContainerContext = createContext<HTMLElement | null>(null);

/**
 * The element overlays (Drawer, Tooltip) portal into. Inside a ThemeScope it is
 * the scope itself, so overlays pick up that scope's theme; elsewhere it is
 * undefined and Radix falls back to document.body.
 */
export function usePortalContainer(): HTMLElement | undefined {
  return useContext(PortalContainerContext) ?? undefined;
}

export type ThemeScopeProps = ComponentPropsWithRef<"div"> & { theme: Theme };

/** Pins a subtree to one theme. The app theme itself lives on <html data-theme>. */
export function ThemeScope({ theme, className, children, ...props }: ThemeScopeProps) {
  const [node, setNode] = useState<HTMLDivElement | null>(null);
  return (
    <div ref={setNode} data-theme={theme} className={cn("bg-bg text-ink", className)} {...props}>
      <PortalContainerContext value={node}>{children}</PortalContainerContext>
    </div>
  );
}
