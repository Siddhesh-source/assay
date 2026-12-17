"use client";

import { Alert, Button, Field, Textarea } from "@assay/ui";
import { useState, type FormEvent } from "react";
import { api, ApiError } from "../../lib/client/api";

type Props = { orgSlug: string; integrationId: string; folders: Record<string, string[]> };
type State = { kind: "idle" } | { kind: "saving" } | { kind: "saved"; repositories: number } | { kind: "error"; message: string };

export const DEFAULT_FOLDERS_TEXT = "terraform, infra, iac, deploy and the repository root";

/** "acme/infra: terraform, /" per line; "/" is the repository root. */
export function formatFolders(folders: Record<string, string[]>): string {
  return Object.entries(folders)
    .map(([repo, list]) => `${repo}: ${list.map((f) => f || "/").join(", ")}`)
    .join("\n");
}

export function parseFolders(text: string): { folders: Record<string, string[]> } | { error: string } {
  const folders: Record<string, string[]> = {};
  for (const [i, raw] of text.split("\n").entries()) {
    const line = raw.trim();
    if (!line) continue;
    const at = line.indexOf(":");
    const repo = at > 0 ? line.slice(0, at).trim() : "";
    const list = line
      .slice(at + 1)
      .split(",")
      .map((f) => f.trim())
      .filter(Boolean)
      .map((f) => (f === "/" ? "" : f));
    if (!repo || list.length === 0) return { error: `Line ${i + 1}: write it as owner/repository: folder, folder.` };
    folders[repo] = list;
  }
  return { folders };
}

/** Where drafted fixes may change files, per repository. Repositories not listed use the defaults. */
export function IacFoldersEditor({ orgSlug, integrationId, folders }: Props) {
  const [text, setText] = useState(() => formatFolders(folders));
  const [state, setState] = useState<State>({ kind: "idle" });

  async function save(event: FormEvent) {
    event.preventDefault();
    const parsed = parseFolders(text);
    if ("error" in parsed) return setState({ kind: "error", message: parsed.error });
    setState({ kind: "saving" });
    try {
      const { repositories } = await api<{ repositories: number }>(`/api/v1/orgs/${orgSlug}/integrations/${integrationId}/iac-folders`, { method: "PUT", body: parsed });
      setState({ kind: "saved", repositories });
    } catch (error) {
      setState({ kind: "error", message: error instanceof ApiError ? error.message : "Couldn't save the folders. Try again." });
    }
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-3">
      <Field
        id={`iac-folders-${integrationId}`}
        label="Folders Assay may change"
        hint={`One repository per line, as owner/repository: folder, folder. Use / for the root. Repositories not listed use ${DEFAULT_FOLDERS_TEXT}.`}
      >
        <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} placeholder="acme/platform: terraform/prod, modules" className="font-mono text-mono" />
      </Field>
      {state.kind === "error" ? <Alert tone="critical">{state.message}</Alert> : null}
      {state.kind === "saved" ? (
        <Alert tone="success">
          Saved. {state.repositories === 0 ? "Every repository uses the defaults." : state.repositories === 1 ? "1 repository has its own folders." : `${state.repositories} repositories have their own folders.`}
        </Alert>
      ) : null}
      <div>
        <Button type="submit" size="sm" disabled={state.kind === "saving"}>
          {state.kind === "saving" ? "Saving…" : "Save folders"}
        </Button>
      </div>
    </form>
  );
}
