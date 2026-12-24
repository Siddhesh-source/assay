"use client";

import { Tabs as RadixTabs } from "radix-ui";
import { type ComponentPropsWithRef } from "react";
import { cn } from "./cn";
import { focusRing } from "./focus";

/** Tabs on Radix (arrow keys move between tabs). A segmented control: the selected tab is raised. */
export const Tabs = RadixTabs.Root;

export function TabsList({ className, ...props }: ComponentPropsWithRef<typeof RadixTabs.List>) {
  return <RadixTabs.List className={cn("inline-flex gap-1 rounded-control border border-line bg-rail p-1", className)} {...props} />;
}

export function TabsTrigger({ className, ...props }: ComponentPropsWithRef<typeof RadixTabs.Trigger>) {
  return (
    <RadixTabs.Trigger
      className={cn(
        "inline-flex h-8 cursor-pointer items-center gap-2 rounded-sm px-3 text-dense font-medium text-ink-muted transition-colors hover:text-ink",
        "data-[state=active]:bg-surface data-[state=active]:text-ink data-[state=active]:shadow-raised data-[state=active]:ring-1 data-[state=active]:ring-line",
        focusRing,
        className,
      )}
      {...props}
    />
  );
}

export function TabsContent({ className, ...props }: ComponentPropsWithRef<typeof RadixTabs.Content>) {
  return <RadixTabs.Content className={cn("pt-5", focusRing, className)} {...props} />;
}
