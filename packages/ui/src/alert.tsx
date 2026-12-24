import { CircleAlert, CircleCheck, Info } from "lucide-react";
import { type ComponentPropsWithRef } from "react";
import { cn } from "./cn";

export type AlertTone = "info" | "success" | "critical";

const ICON = { info: Info, success: CircleCheck, critical: CircleAlert } as const;
const ICON_CLASS = { info: "text-ink-muted", success: "text-pass", critical: "text-critical" } as const;

export type AlertProps = ComponentPropsWithRef<"div"> & { tone?: AlertTone };

/** Inline message. Critical alerts are announced immediately; others politely. */
export function Alert({ tone = "info", className, children, ...props }: AlertProps) {
  const Icon = ICON[tone];
  return (
    <div
      role={tone === "critical" ? "alert" : "status"}
      data-tone={tone}
      className={cn(
        "flex items-start gap-2 rounded-control border bg-surface px-3.5 py-2.5 text-dense text-ink",
        tone === "critical" ? "border-critical/40" : "border-line",
        className,
      )}
      {...props}
    >
      <Icon aria-hidden strokeWidth={1.5} className={cn("mt-px size-4 shrink-0", ICON_CLASS[tone])} />
      <div className="min-w-0">{children}</div>
    </div>
  );
}
