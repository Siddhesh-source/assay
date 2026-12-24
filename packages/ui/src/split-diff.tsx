import { cn } from "./cn";
import { focusRing } from "./focus";

export type SplitDiffCell = { no: number; text: string; kind: "same" | "add" | "del" } | null;
export type SplitDiffRow = { kind: "row"; left: SplitDiffCell; right: SplitDiffCell } | { kind: "gap"; lines: number };
export type SplitDiffProps = { rows: SplitDiffRow[]; /** Names the table, e.g. the file path. */ label: string; className?: string };

const SPOKEN = { add: "Added: ", del: "Removed: ", same: "" } as const;

/**
 * A side-by-side diff: before on the left, after on the right, mono with line numbers. Changes
 * carry a tinted row and a sign, and are spoken as "Added" / "Removed", so colour isn't the only cue.
 */
export function SplitDiff({ rows, label, className }: SplitDiffProps) {
  return (
    // Long lines scroll sideways, so the region takes focus: keyboard users scroll it with the arrows.
    <div role="region" aria-label={label} tabIndex={0} className={cn("relative overflow-x-auto rounded-card border border-line", focusRing, className)}>
      <table className="w-full border-collapse font-mono text-mono">
        <caption className="sr-only">{label}</caption>
        <thead className="sr-only">
          <tr>
            <th scope="col">Line before</th>
            <th scope="col">Before</th>
            <th scope="col">Line after</th>
            <th scope="col">After</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) =>
            row.kind === "gap" ? (
              <tr key={i} className="bg-ink/5 text-ink-muted">
                <td colSpan={4} className="px-3 py-1 text-dense">
                  {row.lines} unchanged {row.lines === 1 ? "line" : "lines"}
                </td>
              </tr>
            ) : (
              <tr key={i} className="align-top">
                <Cell cell={row.left} />
                <Cell cell={row.right} divider />
              </tr>
            ),
          )}
        </tbody>
      </table>
    </div>
  );
}

function Cell({ cell, divider = false }: { cell: SplitDiffCell; divider?: boolean }) {
  const tone = cell?.kind === "add" ? "bg-pass/10" : cell?.kind === "del" ? "bg-critical/10" : cell ? "" : "bg-ink/4";
  const sign = cell?.kind === "add" ? "+" : cell?.kind === "del" ? "-" : " ";
  return (
    <>
      <td className={cn("w-10 px-2 text-right text-ink-muted tabular-nums select-none", divider && "border-l border-line", tone)}>{cell?.no ?? ""}</td>
      <td className={cn("w-1/2 pr-3 whitespace-pre", tone)} data-kind={cell?.kind ?? "empty"}>
        {cell ? (
          <>
            <span aria-hidden className="select-none text-ink-muted">
              {sign}{" "}
            </span>
            <span className="sr-only">{SPOKEN[cell.kind]}</span>
            {cell.text}
          </>
        ) : null}
      </td>
    </>
  );
}
