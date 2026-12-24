"use client";

import { X } from "lucide-react";
import { Dialog } from "radix-ui";
import { type ComponentPropsWithRef, type ReactNode } from "react";
import { cn } from "./cn";
import { focusRing } from "./focus";
import { usePortalContainer } from "./theme-scope";

/**
 * Inset right-hand panel on Radix Dialog. Pass modal={false} to keep the list behind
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
          "fixed inset-0 z-40 bg-scrim",
          "data-[state=open]:animate-overlay-in data-[state=closed]:animate-overlay-out",
        )}
      />
      <Dialog.Content
        className={cn(
          "fixed inset-y-0 right-0 z-50 flex w-full max-w-136 flex-col overflow-hidden border-line-strong bg-surface text-ink shadow-overlay sm:inset-y-3 sm:right-3 sm:rounded-card sm:border",
          "data-[state=open]:animate-drawer-in data-[state=closed]:animate-drawer-out",
          "motion-reduce:data-[state=open]:animate-fade-in motion-reduce:data-[state=closed]:animate-fade-out",
          "outline-none",
          className,
        )}
        // Start on the panel, so it is read from its title and no button looks chosen.
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          (event.currentTarget as HTMLElement).focus();
        }}
        {...(description ? {} : { "aria-describedby": undefined })}
        {...props}
      >
        <header className="flex items-start justify-between gap-4 border-b border-line bg-band px-6 py-5">
          <div className="flex min-w-0 flex-col gap-1">
            <Dialog.Title className="text-title text-balance">{title}</Dialog.Title>
            {description ? (
              <Dialog.Description className="text-body text-ink-muted">{description}</Dialog.Description>
            ) : null}
          </div>
          <Dialog.Close
            aria-label="Close"
            className={cn(
              "inline-flex size-8 shrink-0 items-center justify-center rounded-control text-ink-muted",
              "transition-colors duration-(--motion-instant-duration) ease-instant hover:bg-ink/8 hover:text-ink",
              focusRing,
            )}
          >
            <X aria-hidden className="size-4" strokeWidth={1.5} />
          </Dialog.Close>
        </header>
        {/* Focusable, so the arrow keys can scroll it when nothing inside takes focus. */}
        <div role="region" aria-label="Contents" tabIndex={0} className="flex-1 overflow-y-auto px-6 py-6 text-body outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent focus-visible:outline-solid">
          {children}
        </div>
        {footer ? <footer className="flex justify-end gap-2 border-t border-line px-6 py-4">{footer}</footer> : null}
      </Dialog.Content>
    </Dialog.Portal>
  );
}
