"use client";

import { Alert, Button, Field, Textarea } from "@assay/ui";
import { useState, type FormEvent } from "react";
import { api, ApiError } from "../../lib/client/api";

type Props = { orgSlug: string; integrationId: string; savedCount: number | null };
type State = { kind: "idle" } | { kind: "saving" } | { kind: "saved"; count: number } | { kind: "error"; message: string };

/** GW-02's list of people who have left. Sent once and hashed on the server; never shown back. */
export function DepartedEditor({ orgSlug, integrationId, savedCount }: Props) {
  const [text, setText] = useState("");
  const [state, setState] = useState<State>({ kind: "idle" });

  async function save(event: FormEvent) {
    event.preventDefault();
    const emails = text.split(/[\s,;]+/).map((e) => e.trim()).filter(Boolean);
    setState({ kind: "saving" });
    try {
      const { count } = await api<{ count: number }>(`/api/v1/orgs/${orgSlug}/integrations/${integrationId}/departed`, { method: "PUT", body: { emails } });
      setText("");
      setState({ kind: "saved", count });
    } catch (error) {
      setState({ kind: "error", message: error instanceof ApiError ? error.message : "Couldn't save the list. Try again." });
    }
  }

  const current = state.kind === "saved" ? state.count : savedCount;
  return (
    <form onSubmit={save} className="flex flex-col gap-3">
      <p className="text-body text-ink-muted">
        {current === null
          ? "No departed list yet, so GW-02 is not applicable. Add the work addresses of people who have left."
          : `${current} departed ${current === 1 ? "person is" : "people are"} on the list. Saving replaces it.`}
      </p>
      <Field id={`departed-${integrationId}`} label="Departed people's addresses" hint="One per line. Stored only as hashes.">
        <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} />
      </Field>
      {state.kind === "error" ? <Alert tone="critical">{state.message}</Alert> : null}
      {state.kind === "saved" ? <Alert tone="success">Saved. GW-02 uses it from the next check.</Alert> : null}
      <div>
        <Button type="submit" size="sm" disabled={state.kind === "saving"}>
          {state.kind === "saving" ? "Saving…" : "Save list"}
        </Button>
      </div>
    </form>
  );
}
