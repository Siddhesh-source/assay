import { cn } from "./cn";
import { focusRing } from "./focus";
import type { SplitDiffCell, SplitDiffRow } from "./split-diff";

type Line = NonNullable<SplitDiffCell>;

/** Before and after as one column: removed lines, then added, in file order. Gaps are dropped. */
export function unifiedLines(rows: SplitDiffRow[]): Line[] {
  return rows.flatMap((row) => {
    if (row.kind === "gap") return [];
    if (row.left?.kind === "same") return [row.left];
    return [row.left, row.right].filter((c): c is Line => c !== null);
  });
}

const SIGN = { add: "+", del: "-", same: " " } as const;
const SPOKEN = { add: "Added: ", del: "Removed: ", same: "" } as const;
const TONE = { add: "text-pass", del: "text-critical", same: "text-ink-muted" } as const;

export type UnifiedDiffProps = { rows: SplitDiffRow[]; /** Names the region, e.g. the file path. */ label: string; /** The most lines to show; the rest are counted. */ limit?: number; className?: string };

/** A short, one-column diff for a preview. SplitDiff is the full one. */
export function UnifiedDiff({ rows, label, limit = 12, className }: UnifiedDiffProps) {
  const all = unifiedLines(rows);
  while (all.at(-1)?.text.trim() === "") all.pop();
  // Start at the first change, so a preview never opens on context.
  const first = Math.max(all.findIndex((l) => l.kind !== "same" && l.text.trim() !== ""), 0);
  const lines = all.slice(first, first + limit);
  const rest = all.slice(first + limit).filter((l) => l.kind !== "same").length;
  return (
    <div role="region" aria-label={label} tabIndex={0} className={cn("overflow-x-auto rounded-control font-mono text-mono", focusRing, className)}>
      <ol>
        {lines.map((line, i) => (
          <li key={i} data-kind={line.kind} className={cn("whitespace-pre", TONE[line.kind])}>
            <span aria-hidden className="select-none">
              {SIGN[line.kind]}{" "}
            </span>
            <span className="sr-only">{SPOKEN[line.kind]}</span>
            {line.text}
          </li>
        ))}
      </ol>
      {rest > 0 ? <p className="pt-2 text-ink-muted">and {rest} more changed {rest === 1 ? "line" : "lines"}</p> : null}
    </div>
  );
}
