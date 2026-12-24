import { Card, cn, focusRing, SeverityDot } from "@assay/ui";
import type { FindingRow, Waiting } from "@assay/views";
import { ChevronRight, FileText, MessageSquareText } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { formatDate } from "../../lib/format";
import { findingsHref } from "../../lib/findings-params";

const MOST_FINDINGS = 4;
const SEVERITY_WORD = { critical: "Critical", high: "High", medium: "Medium", low: "Low" } as const;
const things = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

type Props = { orgSlug: string; /** Open findings other than the one shown as the next step. */ findings: FindingRow[]; waiting: Waiting };

/** Everything else that needs a person, in one list: findings first, then drafts and answers to review. */
export function Queue({ orgSlug, findings, waiting }: Props) {
  const shown = findings.slice(0, MOST_FINDINGS);
  const empty = shown.length === 0 && waiting.policies === 0 && waiting.answers === 0;
  return (
    <Card role="region" aria-labelledby="queue-heading" className="flex flex-col">
      <h2 id="queue-heading" className="px-5 pt-6 pb-3 text-h2 sm:px-6">
        Also waiting on you
      </h2>
      {empty ? (
        <p className="px-5 pb-6 text-body text-ink-muted sm:px-6">Nothing else. New findings, policy drafts and questionnaire answers to review show up here.</p>
      ) : (
        <ul className="flex flex-col px-2 pb-2 sm:px-3">
          {shown.map((f) => (
            <Row key={f.id} href={findingsHref(orgSlug, { status: "active", severity: [], f: f.id })} mark={<SeverityDot severity={f.severity} />} note={`${SEVERITY_WORD[f.severity]} finding, since ${formatDate(f.firstSeenAt)}`}>
              {f.headline}
            </Row>
          ))}
          {waiting.policies > 0 ? (
            <Row href={`/${orgSlug}/policies`} mark={<FileText aria-hidden strokeWidth={1.5} className="size-4 text-ink-muted" />} note="Read it, answer its questions, approve it">
              {things(waiting.policies, "policy draft to review", "policy drafts to review")}
            </Row>
          ) : null}
          {waiting.answers > 0 ? (
            <Row href={`/${orgSlug}/questionnaires`} mark={<MessageSquareText aria-hidden strokeWidth={1.5} className="size-4 text-ink-muted" />} note="Your evidence doesn't settle these">
              {things(waiting.answers, "questionnaire answer to review", "questionnaire answers to review")}
            </Row>
          ) : null}
        </ul>
      )}
      {waiting.findings > 0 ? (
        <p className="mt-auto border-t border-line px-5 py-3.5 sm:px-6">
          <Link href={`/${orgSlug}/findings`} className={cn("rounded-sm text-dense font-medium text-accent underline-offset-4 hover:underline", focusRing)}>
            See {waiting.findings === 1 ? "the finding" : `all ${waiting.findings} findings`}
          </Link>
        </p>
      ) : null}
    </Card>
  );
}

function Row({ href, mark, note, children }: { href: string; mark: ReactNode; note: string; children: ReactNode }) {
  return (
    <li>
      <Link href={href} className={cn("group flex items-center gap-3 rounded-control px-3 py-2.5 transition-colors duration-(--motion-instant-duration) ease-instant hover:bg-band", focusRing)}>
        <span className="flex w-4 shrink-0 justify-center">{mark}</span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-body font-medium">{children}</span>
          <span className="text-dense text-ink-muted">{note}</span>
        </span>
        <ChevronRight aria-hidden strokeWidth={1.5} className="size-4 shrink-0 text-ink-muted transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" />
      </Link>
    </li>
  );
}
