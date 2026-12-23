import { type ComponentPropsWithRef, type ReactNode } from "react";
import { cn } from "./cn";
import { focusRing } from "./focus";

export type CheckboxProps = Omit<ComponentPropsWithRef<"input">, "type"> & { label: ReactNode; hint?: ReactNode };

/** A labelled native checkbox: the whole row is the target. */
export function Checkbox({ label, hint, className, ...props }: CheckboxProps) {
  return (
    <label className={cn("flex items-start gap-3 text-body text-ink has-disabled:cursor-not-allowed has-disabled:opacity-50", className)}>
      <input type="checkbox" className={cn("mt-0.5 size-4 shrink-0 rounded-control accent-accent", focusRing)} {...props} />
      <span className="flex flex-col">
        <span className="font-medium">{label}</span>
        {hint ? <span className="text-dense text-ink-muted">{hint}</span> : null}
      </span>
    </label>
  );
}
