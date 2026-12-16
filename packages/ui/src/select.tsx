import { ChevronDown } from "lucide-react";
import { type ComponentPropsWithRef } from "react";
import { cn } from "./cn";
import { focusRing } from "./focus";
import { controlBase } from "./input";

export type SelectProps = ComponentPropsWithRef<"select">;

/** Native select: keyboard and screen-reader behaviour for free. */
export function Select({ className, children, ...props }: SelectProps) {
  return (
    <span className={cn("relative inline-flex w-full", className)}>
      <select className={cn(controlBase, focusRing, "cursor-pointer appearance-none pr-8")} {...props}>
        {children}
      </select>
      <ChevronDown
        aria-hidden
        strokeWidth={1.5}
        className="pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2 text-ink-muted"
      />
    </span>
  );
}
