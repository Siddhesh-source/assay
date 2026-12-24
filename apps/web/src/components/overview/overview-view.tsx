import { Button, PageHeader, Section, SegmentMeter, SeverityDot, Sparkline } from "@assay/ui";
import type { FindingRow, Readiness } from "@assay/views";
import Link from "next/link";
import type { ReactNode } from "react";
import { formatRelative, resourceLabel } from "../../lib/format";

type Props = { orgSlug: string; readiness: Readiness; now: Date; canConnect: boolean; /** The "Run a scan now" control, for roles that may use it. */ scan?: ReactNode };

/** The evidence bar's full length: a Type II observation window is commonly 90 days. */
export const EVIDENCE_WINDOW_DAYS = 90;

export function OverviewView({ orgSlug, readiness: r, now, canConnect, scan }: Props) {
  if (r.integrations === 0) {
    return (
      <Empty
        title="Nothing connected yet."
        body={canConnect ? "Connect AWS, GitHub or Google Workspace and Assay runs its first checks within minutes." : "An owner or admin connects your systems; the first checks run within minutes."}
        action={canConnect ? { href: `/${orgSlug}/setup`, label: "Connect a system" } : null}
      />
    );
  }
  if (!r.lastRunAt) {
    return <Empty title="Your first scan is running." body="Results appear here as each check finishes. This page updates on its own." action={null} />;
  }

  return (
    <div className="flex flex-col gap-10">
      <PageHeader title="Readiness" description={`Last checked ${formatRelative(r.lastRunAt, now)}.`} actions={scan} />

      {r.pinned ? <PinnedFinding orgSlug={orgSlug} finding={r.pinned} /> : <p className="border-y border-line py-5 text-body text-ink-muted">Nothing needs attention right now.</p>}

      <section aria-label="Readiness" className="grid gap-x-10 gap-y-8 md:grid-cols-[2fr_1fr_1fr]">
        <Measure label="Security controls passing" value={r.controls.passing} max={r.controls.total} unit={`of ${r.controls.total}`}>
          {r.controls.total === 0 ? "No checks with a result yet." : "Checks that pass on their latest run."}
        </Measure>
        <Measure label="Open critical or high findings" value={r.urgentOpen} max={r.openFindings} tone="ink">
          {r.openFindings === 0 ? "No open findings." : `${r.urgentOpen} of ${r.openFindings} open findings.`}
        </Measure>
        <Measure label="Days of continuous evidence" value={r.evidenceDays} max={EVIDENCE_WINDOW_DAYS}>
          {`Of a ${EVIDENCE_WINDOW_DAYS}-day observation window.`}
        </Measure>
      </section>

      <Section id="families-heading" title="Control families">
        <ul className="border-t border-line">
          {r.families.map((f) => (
            <li key={f.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-8 gap-y-2 border-b border-line py-4 md:grid-cols-[minmax(0,14rem)_minmax(0,1fr)_7rem_auto]">
              <div className="flex items-baseline gap-2">
                <span className="text-body font-medium">{f.name}</span>
                <span className="text-dense text-ink-muted">{f.id}</span>
              </div>
              {f.total > 0 ? <SegmentMeter label={`${f.name} checks passing`} value={f.passing} max={f.total} className="max-w-72 max-md:col-span-2 max-md:row-start-2 max-md:max-w-none" /> : <span aria-hidden className="max-md:hidden" />}
              <span className="text-dense tabular-nums text-ink-muted md:text-right">{f.total === 0 ? "No checks yet" : `${f.passing} of ${f.total} passing`}</span>
              <span className="max-md:hidden">
                <Sparkline values={f.trend} label={`${f.name} passing, last 14 days`} />
              </span>
            </li>
          ))}
        </ul>
      </Section>
    </div>
  );
}

/** The one loud thing on the page: the only element in the critical colour. */
function PinnedFinding({ orgSlug, finding }: { orgSlug: string; finding: FindingRow }) {
  const urgent = finding.severity === "critical" || finding.severity === "high";
  return (
    <section aria-label="Most urgent" data-testid="pinned-finding" className={`flex flex-wrap items-center justify-between gap-x-6 gap-y-4 rounded-card px-6 py-5 ${urgent ? "bg-critical/8" : "bg-bg"}`}>
      <div className="flex min-w-0 flex-col gap-1">
        <h2 className="flex items-baseline gap-2.5 text-h2 font-semibold">
          <SeverityDot severity={finding.severity} />
          {finding.headline}
        </h2>
        <p title={finding.resourceRef} className="truncate pl-4.5 text-dense text-ink-muted">
          Fix this first. Found on <span className="font-mono text-mono">{resourceLabel(finding.resourceRef)}</span>
        </p>
      </div>
      <Button asChild variant="primary">
        <Link href={`/${orgSlug}/findings?f=${finding.id}`}>Open finding</Link>
      </Button>
    </section>
  );
}

function Measure({ label, value, max, unit, tone, children }: { label: string; value: number; max: number; unit?: string; tone?: "accent" | "ink"; children: string }) {
  return (
    <div className="flex flex-col gap-2">
      <SegmentMeter label={label} value={value} max={max} tone={tone}>
        <span className="text-body font-medium">{label}</span>
        <span className="flex items-baseline gap-1.5">
          <span className="font-display text-display tabular-nums">{value}</span>
          {unit ? <span className="text-body text-ink-muted">{unit}</span> : null}
        </span>
      </SegmentMeter>
      <p className="text-dense text-ink-muted">{children}</p>
    </div>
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
