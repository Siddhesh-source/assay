"use client";

import { Button } from "@assay/ui";
import { useState } from "react";
import { api, ApiError } from "../../lib/client/api";

type State = { kind: "idle" } | { kind: "asking" } | { kind: "said"; text: string };

/** "Run a scan now" for every connected system. Results arrive through the page's live updates. */
export function RunScan({ orgSlug, integrationIds }: { orgSlug: string; integrationIds: string[] }) {
  const [state, setState] = useState<State>({ kind: "idle" });

  async function run() {
    setState({ kind: "asking" });
    const results = await Promise.allSettled(integrationIds.map((id) => api(`/api/v1/orgs/${orgSlug}/integrations/${id}/sync`, { method: "POST" })));
    const failures = results.flatMap((r) => (r.status === "rejected" ? [r.reason as unknown] : []));
    if (failures.length < results.length) {
      setState({ kind: "said", text: "Scanning. Results appear here as they arrive." });
      return;
    }
    const [first] = failures;
    setState({ kind: "said", text: first instanceof ApiError ? first.message : "The scan didn't start. Try again." });
  }

  return (
    <div className="flex items-center">
      <span role="status" className="text-dense text-ink-muted not-empty:mr-3">
        {state.kind === "said" ? state.text : ""}
      </span>
      <Button variant="secondary" size="sm" onClick={run} disabled={state.kind === "asking"}>
        {state.kind === "asking" ? "Starting…" : "Run a scan now"}
      </Button>
    </div>
  );
}
