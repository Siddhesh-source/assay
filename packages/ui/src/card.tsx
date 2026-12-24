import { type ComponentPropsWithRef } from "react";
import { cn } from "./cn";

/** Surface panel: a panel that stands apart from the page (TDD "Space, shape and depth"). */
export function Card({ className, ...props }: ComponentPropsWithRef<"div">) {
  return <div className={cn("rounded-card border border-line bg-surface shadow-panel", className)} {...props} />;
}
