import { Button, Card, PageHeader, Proof } from "@assay/ui";
import type { FindingDetail, FindingRow, Readiness, Waiting } from "@assay/views";
import { CircleCheck } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { findingsHref } from "../../lib/findings-params";
import { formatRelative } from "../../lib/format";
import { ChecksPanel } from "./checks-panel";
import { NextStep } from "./next-step";
import { Queue } from "./queue";

type Props = {
  orgSlug: string;
  readiness: Readiness;
  /** The finding to act on next, in full. */
  next: FindingDetail | null;
  /** Open findings, worst first. */
  findings: FindingRow[];
  waiting: Waiting;
  now: Date;
  canConnect: boolean;
  canFix: boolean;
  /** The "Run a scan now" control, for roles that may use it. */
  scan?: ReactNode;
};

/** The state of everything in one sentence. */
export function headline({ passing, total }: Readiness["controls"]): string {
  const work = total - passing;
  if (total === 0) return "No checks have a result yet";
  if (work === 0) return total === 1 ? "Your one check passes" : `All ${total} checks pass`;
  return `${work} of ${total} checks ${work === 1 ? "needs" : "need"} work`;
}

export function OverviewView({ orgSlug, readiness: r, next, findings, waiting, now, canConnect, canFix, scan }: Props) {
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

  const findingHref = Object.fromEntries([...findings].reverse().map((f) => [f.testId, findingsHref(orgSlug, { status: "active", severity: [], f: f.id })]));
  return (
    <div className="flex flex-col gap-7">
      <PageHeader title={headline(r.controls)} description={`Last checked ${formatRelative(r.lastRunAt, now)}.`} actions={scan} />
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.75fr)_minmax(0,1fr)]">
        <div className="xl:col-span-2">
          {next ? (
            <NextStep orgSlug={orgSlug} finding={next} canFix={canFix} />
          ) : (
            <Card className="flex items-center gap-4 p-6 sm:p-7">
              <CircleCheck aria-hidden strokeWidth={1.5} className="size-6 shrink-0 text-pass" />
              <div>
                <p className="text-title">Nothing needs attention right now.</p>
                <p className="text-body text-ink-muted">No open findings. Assay keeps checking and tells you when something changes.</p>
              </div>
            </Card>
          )}
        </div>
        <ChecksPanel readiness={r} findingHref={findingHref} />
        <Queue orgSlug={orgSlug} findings={findings.filter((f) => f.id !== next?.id)} waiting={waiting} />
      </div>
    </div>
  );
}

const FIRST_RUN = ["Assay reads your settings, never your customers' data.", "Each check passes, or becomes a finding with a reason and a fix.", "Every result is recorded as evidence your auditor can verify."];

/** Before there is anything to show: the one thing to do, and what will happen after it. */
function Empty({ title, body, action }: { title: string; body: string; action: { href: string; label: string } | null }) {
  return (
    <Card className="grid overflow-hidden lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
      <div className="flex flex-col items-start gap-3 px-6 py-12 sm:px-10 sm:py-16">
        <h1 className="font-display text-display">{title}</h1>
        <p className="max-w-120 text-read text-ink-muted">{body}</p>
        {action ? (
          <Button asChild variant="primary" size="lg" className="mt-4">
            <Link href={action.href}>{action.label}</Link>
          </Button>
        ) : null}
      </div>
      <Proof className="flex flex-col justify-center gap-5 px-6 py-10 sm:px-10">
        <h2 className="text-h2">What happens then</h2>
        <ol className="flex flex-col">
          {FIRST_RUN.map((step, i) => (
            <li key={step} className="flex gap-4 border-t border-stone-line py-3.5 text-read">
              <span className="text-ink-muted tabular-nums">{i + 1}</span>
              {step}
            </li>
          ))}
        </ol>
      </Proof>
    </Card>
  );
}
