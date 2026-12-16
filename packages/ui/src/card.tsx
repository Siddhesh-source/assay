import { type ComponentPropsWithRef } from "react";
import { cn } from "./cn";

/** Surface panel: hairline and tone, no shadow (TDD "Space, shape and depth"). */
export function Card({ className, ...props }: ComponentPropsWithRef<"div">) {
  return <div className={cn("rounded-card border border-line bg-surface", className)} {...props} />;
}
