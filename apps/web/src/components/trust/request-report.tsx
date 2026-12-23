"use client";

import { Alert, Button, Card, Field, Input, Textarea } from "@assay/ui";
import { useState, type FormEvent } from "react";
import { api, ApiError } from "../../lib/client/api";

const EMPTY = { name: "", email: "", company: "", message: "", website: "" };

export function RequestReport({ slug, company }: { slug: string; company: string }) {
  const [form, setForm] = useState(EMPTY);
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);
  const bind = (key: keyof typeof EMPTY) => ({ value: form[key], onChange: (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value })) });

  async function submit(e: FormEvent) {
    e.preventDefault();
    setState("sending");
    setError(null);
    try {
      await api(`/api/v1/trust/${encodeURIComponent(slug)}/requests`, { method: "POST", body: form });
      setState("sent");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "That didn't send. Try again.");
      setState("idle");
    }
  }

  if (state === "sent") return <Alert tone="success">Thanks. {company} has your request and will reply by email.</Alert>;
  return (
    <Card className="p-5">
      <form onSubmit={submit} className="flex flex-col gap-4" aria-label="Request the report">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="request-name" label="Your name">
            <Input autoComplete="name" maxLength={120} required {...bind("name")} />
          </Field>
          <Field id="request-company" label="Company">
            <Input autoComplete="organization" maxLength={120} required {...bind("company")} />
          </Field>
        </div>
        <Field id="request-email" label="Work email">
          <Input type="email" autoComplete="email" maxLength={254} required {...bind("email")} />
        </Field>
        <Field id="request-message" label="Message (optional)">
          <Textarea rows={3} maxLength={1000} className="font-sans text-body" {...bind("message")} />
        </Field>
        {/* A trap for bots: out of sight, out of the tab order and not announced. */}
        <div aria-hidden className="sr-only">
          <label htmlFor="request-website">Website</label>
          <input id="request-website" tabIndex={-1} autoComplete="off" {...bind("website")} />
        </div>
        {error ? <Alert tone="critical">{error}</Alert> : null}
        <div>
          <Button type="submit" variant="primary" disabled={state === "sending"}>
            {state === "sending" ? "Sending…" : "Request the report"}
          </Button>
        </div>
      </form>
    </Card>
  );
}
