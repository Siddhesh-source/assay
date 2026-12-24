"use client";

import { X } from "lucide-react";
import { Dialog } from "radix-ui";
import { type ComponentPropsWithRef, type ReactNode } from "react";
import { cn } from "./cn";
import { focusRing } from "./focus";
import { usePortalContainer } from "./theme-scope";

/**
 * Right-hand drawer on Radix Dialog. Pass modal={false} to keep the list behind
 * it usable (the findings pattern); modal drawers get a dimmed overlay.
 */
export const Drawer = Dialog.Root;
export const DrawerTrigger = Dialog.Trigger;
export const DrawerClose = Dialog.Close;

export type DrawerContentProps = Omit<ComponentPropsWithRef<typeof Dialog.Content>, "title"> & {
  title: ReactNode;
  description?: ReactNode;
  /** Sticky footer, usually the drawer's actions. */
  footer?: ReactNode;
};

export function DrawerContent({ title, description, footer, className, children, ...props }: DrawerContentProps) {
  const container = usePortalContainer();
  return (
    <Dialog.Portal container={container}>
      <Dialog.Overlay
        className={cn(
          "fixed inset-0 z-40 bg-stone-deep/45",
          "data-[state=open]:animate-overlay-in data-[state=closed]:animate-overlay-out",
        )}
      />
      <Dialog.Content
        className={cn(
          "fixed inset-y-0 right-0 z-50 flex w-full max-w-120 flex-col border-l border-line bg-surface text-ink shadow-overlay",
          "data-[state=open]:animate-drawer-in data-[state=closed]:animate-drawer-out",
          "motion-reduce:data-[state=open]:animate-fade-in motion-reduce:data-[state=closed]:animate-fade-out",
          "outline-none",
          className,
        )}
        {...(description ? {} : { "aria-describedby": undefined })}
        {...props}
      >
        <header className="flex items-start justify-between gap-4 border-b border-line px-6 py-4">
          <div className="flex min-w-0 flex-col gap-1">
            <Dialog.Title className="text-h2 font-semibold">{title}</Dialog.Title>
            {description ? (
              <Dialog.Description className="text-body text-ink-muted">{description}</Dialog.Description>
            ) : null}
          </div>
          <Dialog.Close
            aria-label="Close"
            className={cn(
              "inline-flex size-7 shrink-0 items-center justify-center rounded-control text-ink-muted",
              "transition-colors duration-(--motion-instant-duration) ease-instant hover:bg-ink/5 hover:text-ink",
              focusRing,
            )}
          >
            <X aria-hidden className="size-4" strokeWidth={1.5} />
          </Dialog.Close>
        </header>
        <div className="flex-1 overflow-y-auto px-6 py-4 text-body">{children}</div>
        {footer ? <footer className="flex justify-end gap-2 border-t border-line px-6 py-4">{footer}</footer> : null}
      </Dialog.Content>
    </Dialog.Portal>
  );
}
