"use client";

import { cn, focusRing, Streak } from "@assay/ui";
import type { TestMeta } from "@assay/views";
import { useState } from "react";
import { SystemMark, type System } from "../system-mark";

const READS: Record<System, string> = {
  aws: "Read through a role you create in your own account. Delete the role and access ends.",
  github: "Read through a GitHub App you install on the repositories you choose.",
  google: "Read after a Workspace super admin connects it.",
};
const NAMES: Record<System, string> = { aws: "AWS", github: "GitHub", google: "Google Workspace" };

/** Every check, on the stone. Pointing at one, or tabbing to it, shows what it's for. */
export function CheckExplorer({ tests, headlines }: { tests: TestMeta[]; headlines: Record<string, string> }) {
  const [currentId, setCurrentId] = useState(tests[0]?.id);
  const current = tests.find((t) => t.id === currentId);
  const detail = current ? (
    <div className="flex flex-col gap-5">
      <div className="flex items-center gap-3">
        <SystemMark system={current.connector} className="size-10" />
        <p className="text-body text-on-stone-muted">
          {NAMES[current.connector]}
          <span className="block font-mono text-mono">{current.id}</span>
        </p>
      </div>
      <dl className="flex flex-col gap-4 text-body">
        <div>
          <dt className="text-on-stone-muted">When it fails, you see</dt>
          <dd className="text-lead font-semibold">{headlines[current.id]}</dd>
        </div>
        <div>
          <dt className="text-on-stone-muted">SOC 2 criteria</dt>
          <dd>{current.criteria.join(", ")}</dd>
        </div>
        <div>
          <dt className="text-on-stone-muted">How it&apos;s read</dt>
          <dd>{READS[current.connector]}</dd>
        </div>
        {current.fixable ? (
          <div>
            <dt className="text-on-stone-muted">Fix</dt>
            <dd>Assay can draft this one as a Terraform change.</dd>
          </div>
        ) : null}
      </dl>
    </div>
  ) : null;

  return (
    <div className="grid gap-x-16 gap-y-8 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
      <ul aria-label="Every check" className="border-t border-stone-line">
        {tests.map((t, i) => {
          const on = t.id === currentId;
          return (
            <li key={t.id} className="border-b border-stone-line">
              <button
                type="button"
                aria-pressed={on}
                onClick={() => setCurrentId(t.id)}
                onFocus={() => setCurrentId(t.id)}
                onPointerEnter={(e) => e.pointerType === "mouse" && setCurrentId(t.id)}
                className={cn("grid w-full cursor-pointer grid-cols-[minmax(0,1fr)_4rem] items-center gap-4 py-3 text-left text-lead transition-colors sm:grid-cols-[minmax(0,1fr)_9rem]", on ? "text-on-stone" : "text-on-stone-muted", focusRing)}
              >
                {t.title}
                <Streak short seed={i * 5 + 1} tone={on ? "metal" : "empty"} />
              </button>
              {on ? <div className="pb-6 lg:hidden">{detail}</div> : null}
            </li>
          );
        })}
      </ul>
      <div className="max-lg:hidden">
        <div className="sticky top-28 rounded-card border border-stone-line bg-stone-deep/60 p-7">{detail}</div>
      </div>
    </div>
  );
}
