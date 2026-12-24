import { type ComponentPropsWithRef } from "react";
import { cn } from "./cn";

/** The dark stone ground for proof: a proposed change, or what a check saw. Dark in both themes, so it pins the dark tokens. */
export function Proof({ className, ...props }: ComponentPropsWithRef<"div">) {
  return <div data-theme="dark" className={cn("bg-stone text-ink", className)} {...props} />;
}
