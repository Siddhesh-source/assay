import { Badge, type BadgeTone } from "@assay/ui";
import type { ReactNode } from "react";
import { SystemMark, type System } from "../system-mark";

export type StepState = "todo" | "scanning" | "done" | "attention" | "unavailable";

const STATE: Record<StepState, { label: string; tone: BadgeTone }> = {
  todo: { label: "Not connected", tone: "neutral" },
  scanning: { label: "Connected, scanning", tone: "accent" },
  done: { label: "Connected", tone: "pass" },
  attention: { label: "Needs attention", tone: "warn" },
  unavailable: { label: "Not set up here", tone: "neutral" },
};

type Props = { n: number; system: System; title: string; reads: string; state: StepState; children: ReactNode };

/** One system to connect: what Assay reads from it, whether that works yet, and the way to connect it. */
export function SetupStep({ n, system, title, reads, state, children }: Props) {
  return (
    <li>
      <div className="flex flex-col gap-5 rounded-card border border-line bg-surface p-5 shadow-panel sm:p-7" data-testid={`setup-${n}`}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <SystemMark system={system} className="size-10" />
          <div className="flex min-w-48 flex-1 flex-col gap-1">
            <h2 className="text-h2 font-semibold">
              {title}
            </h2>
            <p className="max-w-xl text-body text-ink-muted">{reads}</p>
          </div>
          <Badge tone={STATE[state].tone} className="mt-1 shrink-0">
            {STATE[state].label}
          </Badge>
        </div>
        {children}
      </div>
    </li>
  );
}
