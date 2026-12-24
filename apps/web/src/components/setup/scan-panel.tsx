import { Badge, CountUp } from "@assay/ui";
import type { ConnectorScan, ScanLine } from "@assay/views";
import { CircleAlert, CircleCheck, CircleDashed, CircleMinus, type LucideIcon } from "lucide-react";

const NAME: Record<ConnectorScan["kind"], string> = { aws: "AWS", github: "GitHub", google: "Google Workspace" };
const LINE: Record<ScanLine["status"], { icon: LucideIcon; className: string; said: string }> = {
  pass: { icon: CircleCheck, className: "text-pass", said: "Passing" },
  fail: { icon: CircleAlert, className: "text-warn", said: "Needs work" },
  error: { icon: CircleAlert, className: "text-ink-muted", said: "Couldn't check" },
  not_applicable: { icon: CircleMinus, className: "text-ink-muted", said: "Nothing to check" },
  not_run: { icon: CircleDashed, className: "text-ink-muted", said: "Waiting" },
};

/** The first scan as it arrives, by connector (TDD "First scan"). `connected`: the systems being read. */
export function ScanPanel({ scan, connected }: { scan: ConnectorScan[]; connected: ConnectorScan["kind"][] }) {
  const shown = scan.filter((c) => connected.includes(c.kind));
  const sum = (pick: (c: ConnectorScan) => number) => shown.reduce((n, c) => n + pick(c), 0);
  const total = sum((c) => c.lines.length);
  const ran = sum((c) => c.ran);

  return (
    <section aria-labelledby="scan-heading" className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 id="scan-heading" className="font-display text-h1">
          Your first scan
        </h2>
        <p role="status" className="text-body text-ink-muted">
          {ran === 0 ? "Reading your settings. Results land here as they arrive; you can leave this page." : ran < total ? "Results are arriving." : "Every check has a result."}
        </p>
      </div>
      <dl className="grid grid-cols-3 divide-x divide-line rounded-card border border-line bg-surface shadow-panel">
        <Count label={`of ${total} checks run`} value={ran} />
        <Count label="passing" value={sum((c) => c.passing)} />
        <Count label="need work" value={sum((c) => c.failing)} />
      </dl>
      {shown.map((c) => (
        <div key={c.kind} data-testid={`scan-${c.kind}`} className="overflow-hidden rounded-card border border-line bg-surface shadow-panel">
          <div className="flex items-center justify-between gap-4 border-b border-line bg-band px-5 py-3">
            <h3 className="text-body font-semibold">{NAME[c.kind]}</h3>
            <Badge tone={c.ran === 0 ? "accent" : "neutral"}>{c.ran === 0 ? "Reading" : `${c.ran} of ${c.lines.length} checked`}</Badge>
          </div>
          <ul className="flex flex-col divide-y divide-line px-5">
            {c.lines.map((line) => (
              <Line key={line.id} line={line} />
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

function Count({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex flex-col-reverse gap-0.5 px-5 py-4">
      <dt className="text-dense text-ink-muted">{label}</dt>
      <dd className="font-display text-display">
        <CountUp value={value} />
      </dd>
    </div>
  );
}

function Line({ line }: { line: ScanLine }) {
  const { icon: Icon, className, said } = LINE[line.status];
  const waiting = line.status === "not_run";
  return (
    // Keyed by status, so a line fades in again when its result arrives.
    <li key={line.status} className={`flex items-center gap-3 py-2.5 text-body ${waiting ? "text-ink-muted" : "animate-fade-in"}`}>
      <Icon aria-hidden strokeWidth={1.5} className={`size-4 shrink-0 ${className}`} />
      <span className="min-w-0 flex-1">{line.text}</span>
      <span className="shrink-0 text-dense text-ink-muted">{said}</span>
    </li>
  );
}
