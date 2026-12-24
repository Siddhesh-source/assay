"use client";

import { Badge, cn, focusRing } from "@assay/ui";
import { FileText } from "lucide-react";
import { useState } from "react";
import type { SampleQuestion } from "./sample";

/** A buyer's questionnaire, answered only where a source backs it up. */
export function BuyerQuestions({ questions }: { questions: SampleQuestion[] }) {
  const [at, setAt] = useState(0);
  const current = questions[at];
  return (
    <div className="grid overflow-hidden rounded-card border border-line bg-surface shadow-panel lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
      <ul aria-label="Questions from a buyer" className="border-line max-lg:border-b lg:border-r">
        {questions.map((q, i) => (
          <li key={q.question} className="border-b border-line last:border-b-0">
            <button type="button" aria-pressed={i === at} onClick={() => setAt(i)} className={cn("flex w-full cursor-pointer flex-col items-start gap-1.5 px-6 py-5 text-left transition-colors hover:bg-ink/3 aria-pressed:bg-accent/7", focusRing)}>
              <span className="text-lead font-medium">{q.question}</span>
              <Badge tone={q.answer ? "pass" : "warn"}>{q.answer ? "Answered" : "Needs you"}</Badge>
            </button>
          </li>
        ))}
      </ul>
      {current ? (
        <div role="status" className="flex flex-col gap-6 p-6 sm:p-10">
          <p className={cn("text-display font-display", current.answer ? "" : "text-ink-muted")}>{current.answer?.short ?? "Left blank."}</p>
          <p className="max-w-130 text-lead text-ink-muted">{current.answer?.detail ?? current.why}</p>
          {current.sources.length > 0 ? (
            <ul aria-label="Sources" className="flex flex-col gap-2.5 border-t border-line pt-5 text-body">
              {current.sources.map((s) => (
                <li key={s} className="flex items-center gap-2.5">
                  <FileText aria-hidden strokeWidth={1.5} className="size-4 text-accent" />
                  {s}
                </li>
              ))}
            </ul>
          ) : (
            <p className="border-t border-line pt-5 text-body">Assay marks it for a person, and the export waits until someone answers.</p>
          )}
        </div>
      ) : null}
    </div>
  );
}
