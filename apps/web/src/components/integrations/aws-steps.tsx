"use client";

import { Alert, Button, Field, Input } from "@assay/ui";
import { CircleCheck, ExternalLink } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent, type ReactNode } from "react";
import { api, ApiError } from "../../lib/client/api";
import { CopyButton } from "./copy-button";
import type { IntegrationRow } from "./types";

type Props = { orgSlug: string; resume: IntegrationRow | null; /** Called once AWS lets us in. */ onConnected?: () => void; /** Letter the steps, for use inside a numbered step of its own. */ lettered?: boolean };

/** Account → stack → verify (TDD "Key screens → Onboarding"), wherever it is shown. */
export function AwsSteps({ orgSlug, resume, onConnected, lettered = false }: Props) {
  const router = useRouter();
  const [integration, setIntegration] = useState<IntegrationRow | null>(resume);
  const [accountId, setAccountId] = useState("");
  const [accountError, setAccountError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"register" | "verify" | null>(null);
  const base = `/api/v1/orgs/${orgSlug}/integrations`;

  async function register(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (!/^\d{12}$/.test(accountId.replace(/[\s-]/g, ""))) {
      setAccountError("An AWS account ID is 12 digits.");
      return;
    }
    setAccountError(null);
    setBusy("register");
    try {
      const { integration: created } = await api<{ integration: IntegrationRow }>(`${base}/aws`, {
        method: "POST",
        body: { accountId },
      });
      setIntegration(created);
      router.refresh();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Something went wrong. Try again.");
    } finally {
      setBusy(null);
    }
  }

  async function verify() {
    if (!integration) return;
    setError(null);
    setBusy("verify");
    try {
      const { integration: checked } = await api<{ integration: IntegrationRow }>(`${base}/${integration.id}/verify`, {
        method: "POST",
      });
      setIntegration(checked);
      if (checked.status === "active") onConnected?.();
      router.refresh();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Something went wrong. Try again.");
    } finally {
      setBusy(null);
    }
  }

  const connected = integration?.status === "active";

  return (
    <div className="flex flex-col gap-6">
      {error ? <Alert tone="critical">{error}</Alert> : null}

      <Step mark={lettered ? "a" : "1"} title="Your AWS account ID" done={integration !== null}>
        {integration ? (
          <p className="font-mono text-mono">{integration.accountId}</p>
        ) : (
          <form onSubmit={register} noValidate className="flex items-end gap-3">
            <Field id="aws-account" label="Account ID" error={accountError} className="w-64">
              <Input
                inputMode="numeric"
                autoComplete="off"
                placeholder="123456789012"
                className="font-mono text-mono"
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                disabled={busy !== null}
              />
            </Field>
            <Button type="submit" variant="primary" disabled={busy !== null}>
              {busy === "register" ? "Saving…" : "Continue"}
            </Button>
          </form>
        )}
      </Step>

      {integration ? (
        <Step mark={lettered ? "b" : "2"} title="Create the read-only role" done={connected}>
          <p className="text-body text-ink-muted">
            Launch the stack in account {integration.accountId}, tick the IAM acknowledgement and create it. It takes about a minute.
          </p>
          <div className="flex flex-col gap-1.5">
            <span className="text-body font-medium">External ID</span>
            <div className="flex items-center gap-2">
              <code className="rounded-control border border-line bg-bg px-2 py-1 font-mono text-mono break-all">
                {integration.externalId}
              </code>
              {integration.externalId ? <CopyButton value={integration.externalId} label="external ID" /> : null}
            </div>
          </div>
          {integration.stackLink ? (
            <div>
              <Button asChild>
                <a href={integration.stackLink} target="_blank" rel="noopener noreferrer">
                  Launch stack in AWS
                  <ExternalLink strokeWidth={1.5} />
                </a>
              </Button>
            </div>
          ) : (
            <Alert tone="info">
              The Launch stack link isn&apos;t configured on this server. Deploy <code className="font-mono text-mono">aws-role.yaml</code>{" "}
              with this external ID instead.
            </Alert>
          )}
        </Step>
      ) : null}

      {integration ? (
        <Step mark={lettered ? "c" : "3"} title="Verify the connection" done={connected}>
          {connected ? (
            <p role="status" className="flex items-center gap-2 text-body">
              <CircleCheck aria-hidden strokeWidth={1.5} className="size-4 text-pass" />
              Connected. Assay can read account {integration.accountId}.
            </p>
          ) : (
            <>
              {integration.lastError ? <Alert tone="critical">{integration.lastError.reason}</Alert> : null}
              <div>
                <Button variant="primary" onClick={verify} disabled={busy !== null}>
                  {busy === "verify" ? "Checking… (up to 10 seconds)" : "Verify connection"}
                </Button>
              </div>
            </>
          )}
        </Step>
      ) : null}
    </div>
  );
}

function Step({ mark, title, done, children }: { mark: string; title: string; done: boolean; children: ReactNode }) {
  return (
    <section aria-label={`Step ${mark}: ${title}`} className="flex gap-4">
      <span
        aria-hidden
        className="flex size-6 shrink-0 items-center justify-center rounded-pill border border-line text-dense text-ink-muted tabular-nums"
      >
        {done ? <CircleCheck strokeWidth={1.5} className="size-4 text-pass" /> : mark}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <h3 className="text-body font-semibold">{title}</h3>
        {children}
      </div>
    </section>
  );
}
