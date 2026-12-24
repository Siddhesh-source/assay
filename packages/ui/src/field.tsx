import { cloneElement, type ReactElement, type ReactNode } from "react";
import { cn } from "./cn";

type ControlProps = { id?: string; "aria-invalid"?: boolean; "aria-describedby"?: string };

export type FieldProps = {
  id: string;
  label: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  /** One control (Input, Select). Field wires its id and aria attributes. */
  children: ReactElement<ControlProps>;
  className?: string;
  /** Label beside the control, for filters. */
  inline?: boolean;
};

export function Field({ id, label, hint, error, children, className, inline = false }: FieldProps) {
  const hintId = hint && !error ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(" ") || undefined;
  return (
    <div className={cn(inline ? "flex items-center gap-2" : "flex flex-col gap-1.5", className)}>
      <label htmlFor={id} className={inline ? "text-dense text-ink-muted max-sm:sr-only" : "text-body font-medium text-ink"}>
        {label}
      </label>
      {cloneElement(children, { id, "aria-invalid": error ? true : undefined, "aria-describedby": describedBy })}
      {hintId ? (
        <p id={hintId} className="text-dense text-ink-muted">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} className="text-dense text-critical">
          {error}
        </p>
      ) : null}
    </div>
  );
}
