"use client";

import { Alert, Button, Field, Input, SettingsSection, Textarea } from "@assay/ui";
import { useRouter } from "next/navigation";
import { useState, type ChangeEvent, type FormEvent } from "react";
import { api, ApiError } from "../../lib/client/api";

/** Import a buyer's questions: pasted (one per line, or cells from a spreadsheet) or a CSV file. */
export function NewQuestionnaire({ orgSlug }: { orgSlug: string }) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [file, setFile] = useState<{ name: string; content: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function pick(e: ChangeEvent<HTMLInputElement>) {
    const chosen = e.target.files?.[0];
    setFile(chosen ? { name: chosen.name, content: await chosen.text() } : null);
    if (chosen && !title) setTitle(chosen.name.replace(/\.[^.]+$/, ""));
  }

  async function start(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const body = { kind: "questionnaire", title, format: file ? "csv" : "text", content: file?.content ?? text };
      const { id } = await api<{ id: string }>(`/api/v1/orgs/${encodeURIComponent(orgSlug)}/documents`, { method: "POST", body });
      router.push(`/${orgSlug}/questionnaires/${id}`);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Couldn't start the questionnaire. Try again.");
      setBusy(false);
    }
  }

  return (
    <SettingsSection id="new-questionnaire" title="New questionnaire" description="Answers cite your approved policies and test results. Anything they don't settle comes back to you.">
      <form onSubmit={start} className="flex flex-col gap-4" aria-label="New questionnaire">
        <Field id="questionnaire-title" label="Name" hint="Usually the buyer, e.g. Globex security review" className="max-w-120">
          <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} required />
        </Field>
        <Field id="questionnaire-text" label="Questions" hint={file ? `Using ${file.name} instead.` : "One per line, or paste the cells from a spreadsheet."}>
          <Textarea rows={6} value={text} onChange={(e) => setText(e.target.value)} disabled={file !== null} required={file === null} />
        </Field>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <Field id="questionnaire-file" label="Or upload a CSV" className="max-w-80">
            <Input type="file" accept=".csv,text/csv" onChange={pick} className="h-auto py-1" />
          </Field>
          <Button type="submit" variant="primary" disabled={busy || !title.trim() || !(file || text.trim())}>
            {busy ? "Starting…" : "Answer with AI"}
          </Button>
        </div>
        {error ? <Alert tone="critical">{error}</Alert> : null}
      </form>
    </SettingsSection>
  );
}
