import { type ComponentPropsWithRef } from "react";
import { cn } from "./cn";

export type KbdProps = ComponentPropsWithRef<"kbd">;

/** A keyboard key hint, for example <Kbd>⌘K</Kbd>. */
export function Kbd({ className, ...props }: KbdProps) {
  return (
    <kbd
      className={cn(
        "inline-flex h-5 min-w-5 items-center justify-center rounded-control border border-line border-b-2 bg-surface px-1 font-mono text-mono text-ink-muted",
        className,
      )}
      {...props}
    />
  );
}
