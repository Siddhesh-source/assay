import { Alert, Badge, type BadgeTone, Proof, Skeleton, SplitDiff, UnifiedDiff } from "@assay/ui";
import type { FixDetail } from "@assay/views";

const RISK: Record<NonNullable<FixDetail["risk"]>, { label: string; tone: BadgeTone }> = {
  low: { label: "Low risk", tone: "pass" },
  medium: { label: "Medium risk", tone: "warn" },
  high: { label: "High risk", tone: "critical" },
};
const CHECK: Record<FixDetail["checks"][number]["status"], { label: string; tone: BadgeTone }> = {
  pass: { label: "Passed", tone: "pass" },
  fail: { label: "Failed", tone: "critical" },
  skipped: { label: "Skipped", tone: "neutral" },
};
const CHECK_NAME: Record<string, string> = { guardrails: "Guardrails", fmt: "terraform fmt", validate: "terraform validate" };

/** Where the fix stands, in one sentence. */
function statusLine(fix: FixDetail): string | null {
  if (fix.status === "proposed") return "Review the change. Approving opens a pull request; nothing changes until someone merges it.";
  if (fix.status === "approved") return fix.prUrl ? "Approved. The pull request is open for review on GitHub." : "Approved. Assay is opening the pull request…";
  if (fix.status === "merged") return "Merged. The next sync shows whether the finding is fixed.";
  return null;
}

/** The drawer's "Proposed fix" tab: why a person is needed, or the diff, checks and PR to approve. */
export function ProposedFix({ fix }: { fix: FixDetail }) {
  if (fix.status === "requested") {
    return (
      <div className="flex flex-col gap-3" role="status" aria-busy="true">
        <p className="text-ink-muted">Assay is finding the Terraform for this resource and drafting a fix. This usually takes under a minute.</p>
        <Skeleton className="h-4 w-2/3" />
        <Skeleton className="h-32 w-full" />
      </div>
    );
  }
  const line = statusLine(fix);
  return (
    <div className="flex flex-col gap-6">
      {fix.status === "needs_human" ? (
        <Alert tone="info">
          <span className="font-medium">This fix needs a person.</span> {fix.reason ?? "Assay couldn't draft this fix safely."}
        </Alert>
      ) : null}

      {fix.repository ? (
        <div className="flex flex-wrap items-center gap-2 text-dense">
          <span className="font-mono text-mono">{fix.repository}</span>
          {fix.baseBranch ? <span className="text-ink-muted">into {fix.baseBranch}</span> : null}
          {fix.risk ? <Badge tone={RISK[fix.risk].tone}>{RISK[fix.risk].label}</Badge> : null}
          {fix.prUrl ? (
            <a className="ml-auto text-accent underline-offset-2 hover:underline" href={fix.prUrl} target="_blank" rel="noreferrer">
              View pull request
            </a>
          ) : null}
        </div>
      ) : null}
      {line ? <p className="text-dense text-ink-muted">{line}</p> : null}

      {fix.files.length > 0 ? (
        <section aria-labelledby="fix-diff-heading" className="flex flex-col gap-3">
          <h3 id="fix-diff-heading" className="text-h2">
            Change
          </h3>
          {fix.files.map((file) => (
            <div key={file.path} className="flex flex-col gap-1.5">
              <p className="flex items-center gap-2 text-dense">
                <span className="font-mono text-mono">{file.path}</span>
                {file.created ? <Badge>New file</Badge> : null}
                <span className="text-ink-muted tabular-nums">
                  +{file.added} −{file.removed}
                </span>
              </p>
              <Proof className="overflow-hidden rounded-card">
                <SplitDiff label={`Changes to ${file.path}`} rows={file.rows} className="border-stone-line max-sm:hidden" />
                <UnifiedDiff label={`Changes to ${file.path}, one column`} rows={file.rows} limit={400} className="p-4 sm:hidden" />
              </Proof>
            </div>
          ))}
        </section>
      ) : null}

      {fix.checks.length > 0 ? (
        <section aria-labelledby="fix-checks-heading" className="flex flex-col gap-2">
          <h3 id="fix-checks-heading" className="text-h2">
            Checks
          </h3>
          <ul className="flex flex-col gap-2">
            {fix.checks.map((check) => (
              <li key={check.name} className="flex items-start gap-3 text-dense">
                <Badge tone={CHECK[check.status].tone}>{CHECK[check.status].label}</Badge>
                <span>
                  <span className="font-medium">{CHECK_NAME[check.name] ?? check.name}</span> <span className="text-ink-muted">{check.detail}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {fix.prTitle ? (
        <section aria-labelledby="fix-pr-heading" className="flex flex-col gap-2">
          <h3 id="fix-pr-heading" className="text-h2">
            Pull request
          </h3>
          <div className="flex flex-col gap-2 rounded-card border border-line bg-bg p-4">
            <p className="font-medium">{fix.prTitle}</p>
            {/* Shown as text: the model wrote it, so it is never rendered as HTML or markdown here. */}
            <p className="whitespace-pre-wrap text-dense text-ink-muted">{fix.prBody}</p>
          </div>
        </section>
      ) : null}
    </div>
  );
}
