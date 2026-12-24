import { Badge, Button, Card, Kbd } from "@assay/ui";
import type { FindingRow } from "@assay/views";
import { formatDate, resourceLabel } from "../../lib/format";
import { EFFORT, SEVERITY_BADGE, STATUS_BADGE } from "./status";

type Props = { finding: FindingRow; canFix: boolean; onOpen: (fix: boolean) => void };

/** The selected finding beside the list, so moving through the list is enough to triage it. */
export function FindingPreview({ finding: f, canFix, onOpen }: Props) {
  const ready = f.status === "fix_proposed" && canFix;
  const facts = [
    ["Effort to fix", f.effort ? EFFORT[f.effort] : null],
    ["First seen", formatDate(f.firstSeenAt)],
    ["Check", f.title],
  ] as const;
  return (
    <aside aria-label="Selected finding" className="sticky top-9 max-xl:hidden">
      <Card className="flex flex-col">
        <div className="flex flex-col items-start gap-4 p-6">
          <div className="flex flex-wrap gap-2">
            <Badge tone={SEVERITY_BADGE[f.severity].tone}>{SEVERITY_BADGE[f.severity].label}</Badge>
            <Badge tone={STATUS_BADGE[f.status].tone}>{STATUS_BADGE[f.status].label}</Badge>
          </div>
          <div className="flex min-w-0 flex-col gap-1.5">
            <h2 className="text-title text-balance">{f.headline}</h2>
            <p title={f.resourceRef} className="font-mono text-mono break-all text-ink-muted">
              {resourceLabel(f.resourceRef)}
            </p>
          </div>
          <p className="text-read text-ink-muted">{f.why ?? "A plain explanation of this finding is on its way."}</p>
          <Button variant="primary" onClick={() => onOpen(ready)}>
            {ready ? "Review the fix" : "Open finding"}
          </Button>
        </div>
        <dl className="border-t border-line px-6 py-2 text-dense">
          {facts.map(([term, value]) =>
            value ? (
              <div key={term} className="flex justify-between gap-6 border-line py-2.5 not-first:border-t">
                <dt className="shrink-0 text-ink-muted">{term}</dt>
                <dd className="text-right">{value}</dd>
              </div>
            ) : null,
          )}
        </dl>
        <p className="rounded-b-card border-t border-line bg-band px-6 py-3 text-dense text-ink-muted">
          <Kbd>j</Kbd> <Kbd>k</Kbd> move, <Kbd>Enter</Kbd> opens, <Kbd>f</Kbd> drafts a fix
        </p>
      </Card>
    </aside>
  );
}
