import { cn } from "@assay/ui";
import { GitHubMark, GoogleMark } from "./brand-icons";

export type System = "aws" | "github" | "google";

/** Which connected system a control test reads, from its id ("GH-05"). */
export const systemOf = (testId: string): System => (testId.startsWith("GH-") ? "github" : testId.startsWith("GW-") ? "google" : "aws");

/** The system's mark on a small tile. Decorative: the name or test id is always beside it. */
export function SystemMark({ system, className }: { system: System; className?: string }) {
  return (
    <span aria-hidden className={cn("inline-flex size-8 shrink-0 items-center justify-center rounded-control border border-line bg-surface text-ink shadow-raised", className)}>
      {system === "github" ? <GitHubMark /> : system === "google" ? <GoogleMark /> : <span className="font-display text-dense leading-none font-semibold tracking-tight">aws</span>}
    </span>
  );
}
