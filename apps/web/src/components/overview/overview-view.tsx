import { Button, Card, Ring, SeverityDot, Sparkline } from "@assay/ui";
import type { FindingRow, Readiness } from "@assay/views";
import Link from "next/link";
import type { ReactNode } from "react";
import { formatRelative } from "../../lib/format";

type Props = { orgSlug: string; readiness: Readiness; now: Date; canConnect: boolean; /** The "Run a scan now" control, for roles that may use it. */ scan?: ReactNode };

/** The evidence ring's full circle: a Type II observation window is commonly 90 days. */
export const EVIDENCE_WINDOW_DAYS = 90;

export function OverviewView({ orgSlug, readiness: r, now, canConnect, scan }: Props) {
  if (r.integrations === 0) {
    return (
      <Empty
        title="Nothing connected yet."
        body={canConnect ? "Connect AWS, GitHub or Google Workspace and Assay runs its first checks within minutes." : "An owner or admin connects your systems; the first checks run within minutes."}
        action={canConnect ? { href: `/${orgSlug}/settings/integrations`, label: "Connect a system" } : null}
      />
    );
  }
  if (!r.lastRunAt) {
    return <Empty title="Your first scan is running." body="Results appear here as each check finishes. This page updates on its own." action={null} />;
  }

  return (
    <div className="flex flex-col gap-10">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="font-display text-display">Readiness</h1>
          <p className="text-body text-ink-muted">Last checked {formatRelative(r.lastRunAt, now)}.</p>
        </div>
        {scan}
      </header>

      {r.pinned ? <PinnedFinding orgSlug={orgSlug} finding={r.pinned} /> : <Card className="px-6 py-5 text-body text-ink-muted">Nothing needs attention right now.</Card>}

      <section aria-label="Readiness" className="grid grid-cols-3 gap-6">
        <Stat label="Security controls passing" ring={{ value: r.controls.passing, max: Math.max(r.controls.total, 1), text: `${r.controls.passing}/${r.controls.total}` }}>
          {r.controls.total === 0 ? "No checks with a result yet." : `${r.controls.passing} of ${r.controls.total} checks pass on their latest run.`}
        </Stat>
        <Stat label="Open critical or high findings" ring={{ value: r.urgentOpen, max: Math.max(r.openFindings, 1), text: String(r.urgentOpen) }}>
          {r.openFindings === 0 ? "No open findings." : `${r.urgentOpen} of ${r.openFindings} open findings.`}
        </Stat>
        <Stat label="Days of continuous evidence" ring={{ value: Math.min(r.evidenceDays, EVIDENCE_WINDOW_DAYS), max: EVIDENCE_WINDOW_DAYS, text: String(r.evidenceDays) }}>
          {`Of a ${EVIDENCE_WINDOW_DAYS}-day observation window.`}
        </Stat>
      </section>

      <section aria-labelledby="families-heading" className="flex flex-col gap-3">
        <h2 id="families-heading" className="text-h2 font-semibold">
          Control families
        </h2>
        <Card>
          <ul>
            {r.families.map((f) => (
              <li key={f.id} className="flex items-center gap-6 border-b border-line px-6 py-4 last:border-b-0">
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="text-body font-medium">{f.name}</span>
                  <span className="text-dense text-ink-muted">{f.id}</span>
                </div>
                <span className="w-32 text-right text-dense tabular-nums text-ink-muted">{f.total === 0 ? "No checks yet" : `${f.passing} of ${f.total} passing`}</span>
                <Sparkline values={f.trend} label={`${f.name} passing, last 14 days`} />
              </li>
            ))}
          </ul>
        </Card>
      </section>
    </div>
  );
}

/** The one loud thing on the page: the only element in the critical colour. */
function PinnedFinding({ orgSlug, finding }: { orgSlug: string; finding: FindingRow }) {
  const urgent = finding.severity === "critical" || finding.severity === "high";
  return (
    <Card data-testid="pinned-finding" className={urgent ? "border-l-2 border-l-critical px-6 py-5" : "px-6 py-5"}>
      <div className="flex items-start justify-between gap-6">
        <div className="flex min-w-0 flex-col gap-1">
          <span className="text-dense font-medium text-ink-muted">Most urgent</span>
          <p className="flex items-center gap-2 text-h2 font-semibold">
            <SeverityDot severity={finding.severity} />
            {finding.headline}
          </p>
          <p className="truncate font-mono text-mono text-ink-muted">{finding.resourceRef}</p>
        </div>
        <Button asChild size="sm" variant="secondary">
          <Link href={`/${orgSlug}/findings?f=${finding.id}`}>Open finding</Link>
        </Button>
      </div>
    </Card>
  );
}

function Stat({ label, ring, children }: { label: string; ring: { value: number; max: number; text: string }; children: string }) {
  return (
    <Card className="flex items-center gap-4 px-6 py-5">
      <Ring value={ring.value} max={ring.max} label={label} tone="ink" size={64}>
        {ring.text}
      </Ring>
      <div className="flex flex-col gap-1">
        <span className="text-body font-medium">{label}</span>
        <span className="text-dense text-ink-muted">{children}</span>
      </div>
    </Card>
  );
}

function Empty({ title, body, action }: { title: string; body: string; action: { href: string; label: string } | null }) {
  return (
    <div className="flex flex-col items-start gap-4 py-10">
      <h1 className="font-display text-display">{title}</h1>
      <p className="max-w-xl text-body text-ink-muted">{body}</p>
      {action ? (
        <Button asChild variant="primary">
          <Link href={action.href}>{action.label}</Link>
        </Button>
      ) : null}
    </div>
  );
}
