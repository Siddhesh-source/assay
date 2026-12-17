import { type ComponentPropsWithRef } from "react";
import { cn } from "./cn";
import { focusRing } from "./focus";
import { controlBase } from "./input";

export type TextareaProps = ComponentPropsWithRef<"textarea">;

/** Multi-line input with the same border, colours and focus ring as Input. */
export function Textarea({ className, ...props }: TextareaProps) {
  return <textarea className={cn(controlBase, focusRing, "h-auto min-h-20 py-2 font-mono text-mono", className)} {...props} />;
}
