"use client";

import { Alert, Button, Card, Field, Input } from "@assay/ui";
import type { CompanyProfile } from "@assay/views";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { api, ApiError } from "../../lib/client/api";

const splitStack = (text: string) =>
  text
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

/** Headcount and stack: facts only the owner can give, which drafts cite as E1. */
export function ProfileForm({ orgSlug, profile, canEdit }: { orgSlug: string; profile: CompanyProfile; canEdit: boolean }) {
  const router = useRouter();
  const initialStack = profile.stack.length ? profile.stack : profile.suggestedStack;
  const [headcount, setHeadcount] = useState(profile.headcount ? String(profile.headcount) : "");
  const [stack, setStack] = useState(initialStack.join(", "));
  const [state, setState] = useState<{ kind: "idle" | "saving" | "saved" } | { kind: "error"; message: string }>({ kind: "idle" });

  async function save(e: FormEvent) {
    e.preventDefault();
    setState({ kind: "saving" });
    try {
      await api(`/api/v1/orgs/${encodeURIComponent(orgSlug)}/profile`, { method: "PUT", body: { headcount: headcount ? Number(headcount) : null, stack: splitStack(stack) } });
      setState({ kind: "saved" });
      router.refresh();
    } catch (error) {
      setState({ kind: "error", message: error instanceof ApiError ? error.message : "Couldn't save the profile. Try again." });
    }
  }

  const empty = profile.headcount === null && profile.stack.length === 0;
  return (
    <Card className="flex flex-col gap-4 p-5">
      <div className="flex flex-col gap-1">
        <h2 className="text-body font-semibold">Company profile</h2>
        <p className="text-dense text-ink-muted">Drafts cite these facts. Anything missing is left as a question for you to answer before approving.</p>
      </div>
      {canEdit ? (
        <form onSubmit={save} className="flex flex-wrap items-end gap-3">
          <Field id="profile-headcount" label="People" className="w-32">
            <Input type="number" inputMode="numeric" min={1} max={100000} value={headcount} onChange={(e) => setHeadcount(e.target.value)} />
          </Field>
          <Field id="profile-stack" label="Stack" hint="Comma-separated, e.g. AWS, GitHub, Google Workspace, Linear" className="min-w-80 flex-1">
            <Input value={stack} onChange={(e) => setStack(e.target.value)} maxLength={600} />
          </Field>
          <Button type="submit" disabled={state.kind === "saving"}>
            {state.kind === "saving" ? "Saving…" : "Save profile"}
          </Button>
          <p role="status" className="w-full text-dense text-ink-muted">
            {state.kind === "saved" ? "Profile saved. New drafts will cite it." : empty && profile.suggestedStack.length ? "Stack suggested from your connected integrations. Check it and save." : ""}
          </p>
          {state.kind === "error" ? <Alert tone="critical">{state.message}</Alert> : null}
        </form>
      ) : (
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-dense">
          <dt className="text-ink-muted">People</dt>
          <dd>{profile.headcount ?? "Not given"}</dd>
          <dt className="text-ink-muted">Stack</dt>
          <dd>{profile.stack.length ? profile.stack.join(", ") : "Not given"}</dd>
        </dl>
      )}
    </Card>
  );
}
