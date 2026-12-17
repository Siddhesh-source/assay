"use client";

import { confirmMarkers, type PolicySection } from "@assay/ai/policies";
import { Alert, Badge, Button, Card, Skeleton, Textarea } from "@assay/ui";
import type { PolicyDetail } from "@assay/views";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, ApiError } from "../../lib/client/api";
import { formatDateTime } from "../../lib/format";
import { PolicyMarkdown } from "./policy-markdown";
import { POLICY_STATUS } from "./status";

type Props = { orgSlug: string; detail: PolicyDetail; canEdit: boolean; canApprove: boolean };
type Busy = "save" | "approve" | "draft" | null;

const outlineOnly = (detail: PolicyDetail): PolicySection[] => detail.template.outline.map((heading) => ({ heading, body_md: "" }));

/**
 * One policy (TDD "policy agent and editor with citations"): read, edit section by section with a
 * live preview, save as a new version, approve. Older versions are read-only.
 */
export function PolicyEditor({ orgSlug, detail, canEdit, canApprove }: Props) {
  const router = useRouter();
  const { template, current, versions } = detail;
  const latest = versions[0]?.version ?? 0;
  const isLatest = !current || current.version === latest;
  const base = `/api/v1/orgs/${encodeURIComponent(orgSlug)}`;
  const [editing, setEditing] = useState<PolicySection[] | null>(null);
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<string | null>(null);

  const sections = editing ?? current?.sections ?? [];
  const citations = current?.status === "failed" ? [] : (current?.citations ?? []);
  const open = confirmMarkers(sections);
  const blank = editing?.some((s) => !s.body_md.trim()) ?? false;

  async function run(kind: Exclude<Busy, null>, call: () => Promise<unknown>, after?: () => void) {
    setBusy(kind);
    setError(null);
    try {
      await call();
      after?.();
      router.refresh();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "That didn't go through. Try again.");
    } finally {
      setBusy(null);
    }
  }
  const save = () =>
    run("save", () => api(`${base}/policies/${template.key}/versions`, { method: "POST", body: { basedOn: latest, sections: editing } }), () => {
      setEditing(null);
      router.push(`/${orgSlug}/policies/${template.key}`);
    });
  const approve = () => run("approve", () => api(`${base}/policies/${template.key}/approve`, { method: "POST", body: { version: current?.version } }));
  const draftAgain = () => run("draft", () => api(`${base}/documents`, { method: "POST", body: { kind: "policy", policyKey: template.key } }));

  const approveBlocker =
    current?.status !== "draft" ? null : open.length ? `Answer the ${open.length === 1 ? "open question" : `${open.length} open questions`} first.` : null;

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <Link href={`/${orgSlug}/policies`} className="text-dense text-ink-muted hover:text-ink">
            ← Policies
          </Link>
          <h1 className="text-h1 font-semibold">{template.title}</h1>
          <p className="flex flex-wrap items-center gap-2 text-dense text-ink-muted">
            {current ? <Badge tone={POLICY_STATUS[current.status].tone}>{POLICY_STATUS[current.status].label}</Badge> : <Badge>{POLICY_STATUS.not_drafted.label}</Badge>}
            {current ? <span className="tabular-nums">Version {current.version}</span> : null}
            <span className="font-mono text-mono">{template.criteria.join(" ")}</span>
          </p>
        </div>
        {isLatest && !editing ? (
          <div className="flex flex-wrap items-center gap-2">
            {canEdit && current?.status !== "drafting" ? (
              <>
                <Button variant="ghost" size="sm" onClick={draftAgain} disabled={busy !== null}>
                  {busy === "draft" ? "Starting…" : current ? "Redraft with AI" : "Draft with AI"}
                </Button>
                <Button variant="secondary" size="sm" onClick={() => setEditing(current && current.status !== "failed" ? current.sections : outlineOnly(detail))} disabled={busy !== null}>
                  {current && current.status !== "failed" ? "Edit" : "Write by hand"}
                </Button>
              </>
            ) : null}
            {canApprove && current?.status === "draft" ? (
              <Button size="sm" onClick={approve} disabled={busy !== null || approveBlocker !== null} aria-describedby={approveBlocker ? "approve-blocker" : undefined}>
                {busy === "approve" ? "Approving…" : `Approve version ${current.version}`}
              </Button>
            ) : null}
          </div>
        ) : null}
      </header>
      {approveBlocker && canApprove && !editing ? (
        <p id="approve-blocker" className="-mt-4 text-right text-dense text-ink-muted">
          {approveBlocker}
        </p>
      ) : null}

      {!isLatest && current ? (
        <Alert tone="info">
          You&apos;re viewing version {current.version}, which is read-only.{" "}
          <Link className="font-medium text-accent hover:underline" href={`/${orgSlug}/policies/${template.key}`}>
            Go to version {latest}
          </Link>
        </Alert>
      ) : null}
      {current?.status === "approved" ? (
        <Alert tone="success">
          Approved {current.approvedAt ? formatDateTime(current.approvedAt) : ""}
          {current.approvedBy ? ` by ${current.approvedBy}` : ""}.
        </Alert>
      ) : null}
      {current?.status === "failed" ? (
        <Alert tone="critical">
          <span className="font-medium">The agent couldn&apos;t draft this version.</span> {current.error}
        </Alert>
      ) : null}
      {error ? <Alert tone="critical">{error}</Alert> : null}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="flex flex-col gap-4">
          {current?.status === "drafting" ? (
            <Card className="flex flex-col gap-3 p-5" aria-busy="true">
              <p role="status" className="text-body font-medium">
                The agent is drafting this policy from your settings. This page updates when it&apos;s done.
              </p>
              {Array.from({ length: 4 }, (_, i) => (
                <Skeleton key={i} className="h-16 w-full" />
              ))}
            </Card>
          ) : sections.length === 0 ? (
            <Card className="flex flex-col items-start gap-2 px-6 py-8">
              <p className="text-body font-medium">Not drafted yet.</p>
              <p className="text-body text-ink-muted">{canEdit ? "Draft it with AI from your real settings, or write it by hand." : "An owner or admin drafts and approves this policy."}</p>
            </Card>
          ) : (
            sections.map((s, i) => (
              <Card key={s.heading} className="flex flex-col gap-3 p-5" data-testid={`section-${i}`}>
                <h2 className="text-body font-semibold">{s.heading}</h2>
                {editing ? (
                  <div className="grid gap-4 xl:grid-cols-2">
                    <Textarea
                      aria-label={`${s.heading} (markdown)`}
                      value={s.body_md}
                      rows={8}
                      maxLength={8000}
                      onChange={(e) => setEditing((prev) => prev?.map((x, j) => (j === i ? { ...x, body_md: e.target.value } : x)) ?? null)}
                    />
                    <div aria-label={`${s.heading} preview`} role="region" className="rounded-card border border-line p-3">
                      {s.body_md.trim() ? <PolicyMarkdown text={s.body_md} citations={citations} evidenceBase={`/${orgSlug}/evidence`} /> : <p className="text-dense text-ink-muted">Nothing written yet.</p>}
                    </div>
                  </div>
                ) : (
                  <PolicyMarkdown text={s.body_md} citations={citations} evidenceBase={`/${orgSlug}/evidence`} />
                )}
              </Card>
            ))
          )}
          {editing ? (
            <div className="flex items-center justify-end gap-2">
              {blank ? <span className="text-dense text-ink-muted">Every section needs some text.</span> : null}
              <Button variant="ghost" onClick={() => setEditing(null)} disabled={busy !== null}>
                Cancel
              </Button>
              <Button onClick={save} disabled={busy !== null || blank}>
                {busy === "save" ? "Saving…" : `Save as version ${latest + 1}`}
              </Button>
            </div>
          ) : null}
        </div>

        <aside className="flex flex-col gap-4 lg:sticky lg:top-6" aria-label="Policy details">
          <Card className="flex flex-col gap-2 p-4">
            <h2 className="text-dense font-semibold">Open questions</h2>
            {open.length ? (
              <ul className="flex list-disc flex-col gap-1 pl-5 text-dense" data-testid="open-questions">
                {open.map((q, i) => (
                  <li key={i}>{q}</li>
                ))}
              </ul>
            ) : (
              <p className="text-dense text-ink-muted">{sections.length ? "None. Every fact is cited or confirmed." : "None yet."}</p>
            )}
          </Card>
          <Card className="flex flex-col gap-2 p-4">
            <h2 className="text-dense font-semibold">Evidence this version may cite</h2>
            {citations.length ? (
              <ol className="flex flex-col gap-2 text-dense">
                {citations.map((c) => (
                  <li key={c.id} id={`citation-${c.id}`} className="flex gap-2">
                    <span className="font-mono text-mono text-ink-muted">{c.id}</span>
                    <span>
                      {c.summary}{" "}
                      {c.source.kind === "test" && c.source.evidenceId ? (
                        <Link className="text-accent hover:underline" href={`/${orgSlug}/evidence?r=${c.source.evidenceId}`}>
                          record #{c.source.seq}
                        </Link>
                      ) : null}
                    </span>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="text-dense text-ink-muted">No evidence list. Draft with AI to cite your settings.</p>
            )}
          </Card>
          {versions.length ? (
            <Card className="flex flex-col gap-2 p-4">
              <h2 className="text-dense font-semibold">Versions</h2>
              <ol className="flex flex-col gap-1 text-dense">
                {versions.map((v) => (
                  <li key={v.version} className="flex items-baseline justify-between gap-2">
                    <Link href={`/${orgSlug}/policies/${template.key}?v=${v.version}`} aria-current={v.version === current?.version ? "page" : undefined} className="tabular-nums hover:underline aria-[current=page]:font-semibold">
                      v{v.version} · {POLICY_STATUS[v.status].label}
                    </Link>
                    <span className="truncate text-ink-muted">{v.author === "agent" ? "Agent" : (v.createdBy ?? "A person")}</span>
                  </li>
                ))}
              </ol>
            </Card>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
