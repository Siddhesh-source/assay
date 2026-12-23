"use client";

import type { TrustSettings } from "@assay/trust";
import { Alert, Badge, Button, Card, Checkbox, Field, Input, Textarea } from "@assay/ui";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { api, ApiError } from "../../lib/client/api";

const PARTS = [
  { key: "showControls", label: "Passing controls", hint: "Names the checks that pass and counts the rest. Failing checks are never named." },
  { key: "showLastVerified", label: "Last checked time", hint: "With the latest fingerprint of your evidence record." },
  { key: "showPolicies", label: "Approved policies", hint: "Titles only, never the text." },
  { key: "acceptRequests", label: "Report requests", hint: "A form for buyers. Requests appear below and in Slack." },
] as const;

export function TrustSettingsForm({ orgSlug, orgName, saved }: { orgSlug: string; orgName: string; saved: TrustSettings }) {
  const router = useRouter();
  const [form, setForm] = useState(saved);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ tone: "success" | "critical"; text: string } | null>(null);
  const path = `/trust/${orgSlug}`;

  async function save(settings: TrustSettings, done: string) {
    setBusy(true);
    setNotice(null);
    try {
      setForm(await api<TrustSettings>(`/api/v1/orgs/${encodeURIComponent(orgSlug)}/trust`, { method: "PUT", body: settings }));
      setNotice({ tone: "success", text: done });
      router.refresh();
    } catch (e) {
      setNotice({ tone: "critical", text: e instanceof ApiError ? e.message : "That didn't save. Try again." });
    } finally {
      setBusy(false);
    }
  }
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void save(form, saved.published ? "Saved. The public page is up to date." : "Saved. Nothing is public until you publish.");
  };

  return (
    <Card className="flex flex-col gap-5 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="flex items-center gap-3 text-body">
          <Badge tone={saved.published ? "pass" : "neutral"}>{saved.published ? "Public" : "Not public"}</Badge>
          {saved.published ? (
            <a href={path} target="_blank" rel="noreferrer" className="font-mono text-mono text-accent hover:underline">
              {path}
            </a>
          ) : (
            <span className="font-mono text-mono text-ink-muted">{path}</span>
          )}
        </p>
        <Button
          size="sm"
          variant={saved.published ? "secondary" : "primary"}
          disabled={busy}
          onClick={() => save({ ...form, published: !saved.published }, saved.published ? "The page is no longer public." : "The page is public.")}
        >
          {saved.published ? "Unpublish" : "Publish"}
        </Button>
      </div>
      <form onSubmit={submit} className="flex flex-col gap-5" aria-label="Trust page">
        <Field id="trust-headline" label="Headline" hint={`Empty: "Security at ${orgName}"`} className="max-w-120">
          <Input value={form.headline} maxLength={120} onChange={(e) => setForm({ ...form, headline: e.target.value })} />
        </Field>
        <Field id="trust-intro" label="Introduction" hint="A sentence or two in your own words.">
          <Textarea rows={3} maxLength={600} className="font-sans text-body" value={form.intro} onChange={(e) => setForm({ ...form, intro: e.target.value })} />
        </Field>
        <fieldset className="flex flex-col gap-3">
          <legend className="mb-3 text-body font-medium">Show on the page</legend>
          {PARTS.map((p) => (
            <Checkbox key={p.key} label={p.label} hint={p.hint} checked={form[p.key]} onChange={(e) => setForm({ ...form, [p.key]: e.target.checked })} />
          ))}
        </fieldset>
        {notice ? <Alert tone={notice.tone}>{notice.text}</Alert> : null}
        <div>
          <Button type="submit" size="sm" disabled={busy}>
            {busy ? "Saving…" : "Save"}
          </Button>
        </div>
      </form>
    </Card>
  );
}
