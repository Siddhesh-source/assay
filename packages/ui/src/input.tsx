import { type ComponentPropsWithRef } from "react";
import { cn } from "./cn";
import { focusRing } from "./focus";

export const controlBase =
  "h-9 w-full rounded-control border border-line-strong bg-surface px-3 shadow-raised text-body text-ink placeholder:text-ink-muted " +
  "transition-colors duration-(--motion-instant-duration) ease-instant hover:border-ink-muted/60 " +
  "disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-critical";

export type InputProps = ComponentPropsWithRef<"input">;

export function Input({ className, ...props }: InputProps) {
  return <input className={cn(controlBase, focusRing, className)} {...props} />;
}
