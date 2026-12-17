"use client";

import { Tabs as RadixTabs } from "radix-ui";
import { type ComponentPropsWithRef } from "react";
import { cn } from "./cn";
import { focusRing } from "./focus";

/** Tabs on Radix (arrow keys move between tabs). The selected tab is marked by an accent underline. */
export const Tabs = RadixTabs.Root;

export function TabsList({ className, ...props }: ComponentPropsWithRef<typeof RadixTabs.List>) {
  return <RadixTabs.List className={cn("flex gap-4 border-b border-line", className)} {...props} />;
}

export function TabsTrigger({ className, ...props }: ComponentPropsWithRef<typeof RadixTabs.Trigger>) {
  return (
    <RadixTabs.Trigger
      className={cn(
        "-mb-px inline-flex h-8 items-center gap-2 border-b-2 border-transparent text-dense font-medium text-ink-muted hover:text-ink",
        "data-[state=active]:border-accent data-[state=active]:text-ink",
        focusRing,
        className,
      )}
      {...props}
    />
  );
}

export function TabsContent({ className, ...props }: ComponentPropsWithRef<typeof RadixTabs.Content>) {
  return <RadixTabs.Content className={cn("pt-4", focusRing, className)} {...props} />;
}
