import { Badge, Button, HashChip, Proof, UnifiedDiff } from "@assay/ui";
import type { FindingDetail } from "@assay/views";
import Link from "next/link";
import { resourceLabel } from "../../lib/format";
import { findingsHref } from "../../lib/findings-params";
import { FactKey } from "../findings/fact-key";
import { observedFacts } from "../findings/observed";
import { SEVERITY_BADGE } from "../findings/status";

const MOST_FACTS = 6;

/** The one thing to do next: what it is and why on the left, the proof on the right. */
export function NextStep({ orgSlug, finding, canFix }: { orgSlug: string; finding: FindingDetail; canFix: boolean }) {
  const ready = finding.fix?.status === "proposed" && finding.fix.files.length > 0;
  const href = (fix: boolean) => findingsHref(orgSlug, { status: "active", severity: [], f: finding.id, ...(fix ? { fix } : {}) });
  const severity = SEVERITY_BADGE[finding.severity];
  return (
    <section aria-label="Do this next" data-testid="pinned-finding" className="grid overflow-hidden rounded-card border border-line bg-surface shadow-panel lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
      <div className="flex flex-col items-start justify-between gap-6 p-5 sm:p-7">
        <div className="flex flex-col items-start gap-4">
          <div className="flex flex-wrap gap-2">
            <Badge tone={severity.tone}>{severity.label}</Badge>
            {ready ? <Badge tone="accent">Fix ready to approve</Badge> : null}
          </div>
          <div className="flex flex-col gap-2.5">
            <h2 className="font-display text-display max-sm:text-h1">{finding.headline}</h2>
            <p className="max-w-130 text-read text-ink-muted">{finding.why ?? `${finding.title}. A plain explanation is on its way.`}</p>
          </div>
          <p title={finding.resourceRef} className="max-w-full truncate font-mono text-mono text-ink-muted">
            {resourceLabel(finding.resourceRef)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          {ready && canFix ? (
            <>
              <Button asChild variant="primary" size="lg">
                <Link href={href(true)}>Review the fix</Link>
              </Button>
              <Button asChild size="lg">
                <Link href={href(false)}>Open finding</Link>
              </Button>
            </>
          ) : (
            <Button asChild variant="primary" size="lg">
              <Link href={href(false)}>Open finding</Link>
            </Button>
          )}
        </div>
      </div>
      <Proof className="flex min-w-0 flex-col justify-between gap-6 p-5 sm:p-7">{ready ? <ProposedChange finding={finding} /> : <WhatWasSeen finding={finding} />}</Proof>
    </section>
  );
}

function ProposedChange({ finding }: { finding: FindingDetail }) {
  const file = finding.fix?.files[0];
  if (!finding.fix || !file) return null;
  const passed = finding.fix.checks.filter((c) => c.status === "pass").length;
  return (
    <>
      <div className="flex min-w-0 flex-col gap-4">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h3 className="text-h2">The proposed change</h3>
          <span className="font-mono text-mono text-ink-muted">
            {file.path} <span className="text-pass">+{file.added}</span> {file.removed ? <span className="text-critical">−{file.removed}</span> : null}
          </span>
        </div>
        <UnifiedDiff label={`Preview of ${file.path}`} rows={file.rows} limit={10} />
      </div>
      <p className="text-dense text-ink-muted">
        {passed} of {finding.fix.checks.length} checks passed. Approving opens a pull request; your team still merges it.
      </p>
    </>
  );
}

function WhatWasSeen({ finding }: { finding: FindingDetail }) {
  const [record] = finding.evidence;
  const facts = finding.observed.status === "ok" ? observedFacts(finding.observed.values).slice(0, MOST_FACTS) : [];
  return (
    <>
      <div className="flex flex-col gap-4">
        <h3 className="text-h2">What the check saw</h3>
        {finding.explanation ? <p className="text-read text-ink">{finding.explanation.what_we_saw}</p> : null}
        {facts.length > 0 ? (
          <dl className="font-mono text-mono">
            {facts.map(([key, value]) => (
              <div key={key} className="flex justify-between gap-6 border-t border-stone-line py-1.5">
                <FactKey name={key} />
                <dd className="truncate">{value}</dd>
              </div>
            ))}
          </dl>
        ) : finding.observed.status === "unavailable" ? (
          <p className="text-body text-ink-muted">{finding.observed.reason}</p>
        ) : null}
      </div>
      {record ? (
        <p className="flex items-center gap-3 text-dense text-ink-muted">
          Recorded as evidence #{record.seq} <HashChip hash={record.hash} label={`Evidence #${record.seq} hash`} />
        </p>
      ) : null}
    </>
  );
}
