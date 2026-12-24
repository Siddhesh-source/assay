"use client";

import { sourceLabel, type AnswerCitation } from "@assay/ai/questionnaires";
import { Alert, Badge, Button, Field, PageHeader, Select, Skeleton, Textarea } from "@assay/ui";
import type { AnswerRow, QuestionnaireDetail } from "@assay/views";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, ApiError } from "../../lib/client/api";
import { ANSWER_LABEL, ANSWER_STATUS, progressOf } from "./status";

type Props = { orgSlug: string; detail: QuestionnaireDetail; canReview: boolean };

/** Where a source can be read. */
function sourceHref(orgSlug: string, { source }: AnswerCitation): string | null {
  if (source.kind === "policy") return `/${orgSlug}/policies/${source.policyKey}?v=${source.version}`;
  if (source.kind === "test") return source.evidenceId ? `/${orgSlug}/evidence?r=${source.evidenceId}` : null;
  return `/${orgSlug}/questionnaires/${source.documentId}`;
}

/** One questionnaire: the answers that need a person first in view, each with why, its sources and a way to settle it. */
export function QuestionnaireReview({ orgSlug, detail, canReview }: Props) {
  const router = useRouter();
  const [show, setShow] = useState<"open" | "all">(detail.counts.needs_review > 0 ? "open" : "all");
  const [resuming, setResuming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const base = `/api/v1/orgs/${encodeURIComponent(orgSlug)}/questionnaires/${detail.id}`;
  const progress = progressOf(detail);
  const open = detail.counts.needs_review + detail.counts.pending;
  const rows = show === "all" ? detail.answers : detail.answers.filter((a) => a.status === "needs_review");

  async function resume() {
    setResuming(true);
    setError(null);
    try {
      await api(`${base}/resume`, { method: "POST", body: {} });
      router.refresh();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Couldn't resume. Try again.");
    } finally {
      setResuming(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={detail.title}
        back={
          <Link href={`/${orgSlug}/questionnaires`} className="hover:text-ink">
            Back to questionnaires
          </Link>
        }
        meta={
          <p role="status" className="flex items-center gap-3 text-dense text-ink-muted">
            <Badge tone={progress.tone}>{progress.label}</Badge>
            {detail.counts.ready + detail.counts.approved} of {detail.total} answered
          </p>
        }
        actions={
          open === 0 ? (
            <Button asChild variant="primary">
              <a href={`${base}/export`} download>
                Export CSV
              </a>
            </Button>
          ) : (
            <p className="text-dense text-ink-muted">Export opens when every question is settled.</p>
          )
        }
      />

      {detail.status === "failed" ? (
        <Alert tone="info">
          <span className="font-medium">The agent stopped early.</span> {detail.error}{" "}
          {canReview ? (
            <Button size="sm" onClick={resume} disabled={resuming} className="ml-2">
              {resuming ? "Resuming…" : "Resume"}
            </Button>
          ) : null}
        </Alert>
      ) : null}
      {error ? <Alert tone="critical">{error}</Alert> : null}

      <div role="group" aria-label="Show" className="flex gap-1 self-start rounded-control border border-line bg-rail p-1">
        <Button size="sm" variant="ghost" className="rounded-sm text-ink-muted aria-pressed:bg-surface aria-pressed:text-ink aria-pressed:shadow-raised aria-pressed:ring-1 aria-pressed:ring-line" aria-pressed={show === "open"} onClick={() => setShow("open")}>
          Needs a person ({detail.counts.needs_review})
        </Button>
        <Button size="sm" variant="ghost" className="rounded-sm text-ink-muted aria-pressed:bg-surface aria-pressed:text-ink aria-pressed:shadow-raised aria-pressed:ring-1 aria-pressed:ring-line" aria-pressed={show === "all"} onClick={() => setShow("all")}>
          All ({detail.total})
        </Button>
      </div>

      {rows.length === 0 ? (
        <p className="rounded-card border border-line bg-surface p-6 text-body text-ink-muted shadow-panel">{detail.counts.pending ? "Nothing needs you yet. Answers appear here as the agent works." : "Nothing left to review."}</p>
      ) : (
        <ol className="flex flex-col gap-4" aria-label="Questions">
          {rows.map((a) => (
            <li key={a.id}>
              {/* A new status is a new card: a finished review never keeps a stale draft. */}
              <AnswerCard key={a.status} orgSlug={orgSlug} row={a} url={`${base}/answers/${a.id}`} canReview={canReview} />
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function AnswerCard({ orgSlug, row, url, canReview }: { orgSlug: string; row: AnswerRow; url: string; canReview: boolean }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [answer, setAnswer] = useState(row.answer ?? "unknown");
  const [body, setBody] = useState(row.body);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const status = ANSWER_STATUS[row.status];
  // "Not known" is the agent giving up, not something to wave through: a person writes that answer.
  const acceptable = row.status !== "approved" && row.answer !== "unknown" && row.body !== "";

  async function submit(input: { answer: string; body: string }) {
    setBusy(true);
    setError(null);
    try {
      await api(url, { method: "POST", body: input });
      setEditing(false);
      router.refresh();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "That didn't save. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-4 rounded-card border border-line bg-surface p-5 shadow-panel sm:p-6" data-testid={`question-${row.position}`}>
      <div className="flex items-start justify-between gap-4">
        <h2 className="text-h2">
          <span className="mr-2 text-ink-muted tabular-nums">{row.position}.</span>
          {row.question}
        </h2>
        <Badge tone={status.tone}>{status.label}</Badge>
      </div>
      {row.status === "pending" ? (
        <Skeleton className="h-10 w-full" />
      ) : editing ? (
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void submit({ answer, body: body.trim() });
          }}
        >
          <Field id={`answer-${row.id}`} label="Answer" className="w-40">
            <Select value={answer} onChange={(e) => setAnswer(e.target.value as typeof answer)}>
              {Object.entries(ANSWER_LABEL).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </Field>
          <Field id={`body-${row.id}`} label="Details" hint="Changing the agent's words makes this your answer, without its sources.">
            <Textarea rows={3} maxLength={2000} value={body} onChange={(e) => setBody(e.target.value)} />
          </Field>
          <div className="flex gap-2">
            <Button type="submit" variant="primary" size="sm" disabled={busy || !body.trim()}>
              {busy ? "Saving…" : "Save and approve"}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setEditing(false)} disabled={busy}>
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <>
          {row.body ? (
            <p className="max-w-170 text-read">
              {row.answer ? <span className="font-medium">{ANSWER_LABEL[row.answer]}. </span> : null}
              {row.body}
            </p>
          ) : null}
          {row.reviewReason ? <p className="text-dense text-ink-muted">Why it needs you: {row.reviewReason}</p> : null}
          {row.citations.length ? (
            <ul aria-label="Sources" className="flex flex-wrap gap-x-4 gap-y-1 text-dense">
              {row.citations.map((c) => {
                const href = sourceHref(orgSlug, c);
                return (
                  <li key={c.id} title={c.summary}>
                    {href ? (
                      <Link href={href} className="text-accent hover:underline">
                        {sourceLabel(c.source)}
                      </Link>
                    ) : (
                      sourceLabel(c.source)
                    )}
                  </li>
                );
              })}
            </ul>
          ) : null}
          {row.status === "approved" && row.reviewedBy ? <p className="text-dense text-ink-muted">{row.author === "human" ? "Written" : "Accepted"} by {row.reviewedBy}</p> : null}
          {canReview ? (
            <div className="flex gap-2">
              {acceptable ? (
                <Button size="sm" onClick={() => submit({ answer: row.answer ?? "unknown", body: row.body })} disabled={busy} aria-label={`Accept answer ${row.position}`}>
                  {busy ? "Saving…" : "Accept"}
                </Button>
              ) : null}
              <Button size="sm" variant={row.answer === "unknown" ? "secondary" : "ghost"} onClick={() => setEditing(true)} disabled={busy} aria-label={`${row.answer === "unknown" ? "Answer" : "Edit"} question ${row.position}`}>
                {row.answer === "unknown" ? "Answer" : "Edit"}
              </Button>
            </div>
          ) : null}
        </>
      )}
      {error ? <Alert tone="critical">{error}</Alert> : null}
    </div>
  );
}
