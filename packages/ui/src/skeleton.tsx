import { type ComponentPropsWithRef } from "react";
import { cn } from "./cn";

/** Placeholder block shaped like the content it stands in for. */
export function Skeleton({ className, ...props }: ComponentPropsWithRef<"div">) {
  return (
    <div
      aria-hidden
      className={cn("max-w-full animate-pulse rounded-control bg-ink/6 motion-reduce:animate-none", className)}
      {...props}
    />
  );
}
