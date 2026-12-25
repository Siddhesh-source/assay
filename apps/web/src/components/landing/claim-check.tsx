"use client";

import { Badge, cn, focusRing } from "@assay/ui";
import { CircleCheck, CircleX, PenLine, Wrench } from "lucide-react";
import { useState } from "react";
import type { SampleClaim, SampleStep } from "./sample-draft";

/** A draft policy whose sentences can be pressed to see who checked each one, and what they did about it. */
export function ClaimCheck({ claims }: { claims: SampleClaim[] }) {
  const [at, setAt] = useState(1);
  const current = claims[at];
  return (
    <div className="grid overflow-hidden rounded-card border border-stone-line lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <div className="flex flex-col gap-5 bg-surface p-6 text-ink sm:p-10">
        <p className="text-body text-ink-muted">Security policy, first draft</p>
        <ul aria-label="Sentences in the draft" className="flex flex-col gap-2">
          {claims.map((c, i) => (
            <li key={c.sentence.text}>
              <button type="button" aria-pressed={i === at} onClick={() => setAt(i)} className={cn("w-full cursor-pointer rounded-control border border-line px-4 py-3 text-left text-lead transition-colors hover:border-accent aria-pressed:border-accent aria-pressed:bg-accent/7", focusRing)}>
                {c.sentence.text}
              </button>
            </li>
          ))}
        </ul>
      </div>
      {current ? (
        <div role="status" data-theme="dark" className="flex flex-col gap-7 bg-stone-deep p-6 text-ink sm:p-10">
          <ol aria-label="How it was checked" className="flex flex-col gap-5">
            {current.steps.map((s) => (
              <li key={s.who} className="grid grid-cols-[1.5rem_minmax(0,1fr)] gap-x-3 text-lead">
                <StepIcon step={s} />
                <p>
                  <span className="block font-semibold">{s.who}</span>
                  <span className="text-ink-muted">{s.says}</span>
                </p>
              </li>
            ))}
          </ol>
          <div className="mt-auto flex flex-col items-start gap-3 border-t border-line pt-6">
            <Badge tone={current.tone}>{current.outcome}</Badge>
            <p className="text-h1 font-semibold">{current.final}</p>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** Writing and repairing are work; only code and the judge give a verdict. */
function StepIcon({ step }: { step: SampleStep }) {
  const look = "mt-1 size-5";
  if (step.stops) return <CircleX aria-hidden strokeWidth={1.5} className={cn(look, "text-critical")} />;
  if (step.who === "Writer agent") return <PenLine aria-hidden strokeWidth={1.5} className={cn(look, "text-ink-muted")} />;
  if (step.who === "Repair agent") return <Wrench aria-hidden strokeWidth={1.5} className={cn(look, "text-ink-muted")} />;
  return <CircleCheck aria-hidden strokeWidth={1.5} className={cn(look, "text-pass")} />;
}
