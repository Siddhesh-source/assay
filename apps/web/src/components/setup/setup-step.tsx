import { Badge, Card, type BadgeTone } from "@assay/ui";
import type { ReactNode } from "react";

export type StepState = "todo" | "scanning" | "done" | "attention" | "unavailable";

const STATE: Record<StepState, { label: string; tone: BadgeTone }> = {
  todo: { label: "Not connected", tone: "neutral" },
  scanning: { label: "Connected, scanning", tone: "accent" },
  done: { label: "Connected", tone: "pass" },
  attention: { label: "Needs attention", tone: "warn" },
  unavailable: { label: "Not set up here", tone: "neutral" },
};

type Props = { n: number; title: string; reads: string; state: StepState; children: ReactNode };

/** One system to connect: what Assay reads from it, whether that works yet, and the way to connect it. */
export function SetupStep({ n, title, reads, state, children }: Props) {
  return (
    <li>
      <Card className="flex flex-col gap-4 px-6 py-5" data-testid={`setup-${n}`}>
        <div className="flex items-start justify-between gap-4">
          <div className="flex flex-col gap-1">
            <h2 className="text-h2 font-semibold">
              <span className="text-ink-muted tabular-nums">{n}.</span> {title}
            </h2>
            <p className="max-w-xl text-body text-ink-muted">{reads}</p>
          </div>
          <Badge tone={STATE[state].tone} className="mt-1 shrink-0">
            {STATE[state].label}
          </Badge>
        </div>
        {children}
      </Card>
    </li>
  );
}
