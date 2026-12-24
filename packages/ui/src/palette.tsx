"use client";

import { Dialog } from "radix-ui";
import { type ComponentPropsWithRef } from "react";
import { cn } from "./cn";

/** A dialog near the top of the screen, for typing where to go. */
export const Palette = Dialog.Root;
export const PaletteTrigger = Dialog.Trigger;

export function PaletteContent({ title, className, children, ...props }: Omit<ComponentPropsWithRef<typeof Dialog.Content>, "title"> & { title: string }) {
  return (
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-40 bg-stone-deep/45 backdrop-blur-xs data-[state=closed]:animate-overlay-out data-[state=open]:animate-overlay-in" />
      <Dialog.Content
        aria-describedby={undefined}
        className={cn("fixed inset-x-4 top-[16vh] z-50 mx-auto max-w-140 overflow-hidden rounded-card border border-line bg-surface text-ink shadow-overlay outline-none data-[state=open]:animate-pop-in motion-reduce:data-[state=open]:animate-fade-in", className)}
        {...props}
      >
        <Dialog.Title className="sr-only">{title}</Dialog.Title>
        {children}
      </Dialog.Content>
    </Dialog.Portal>
  );
}
