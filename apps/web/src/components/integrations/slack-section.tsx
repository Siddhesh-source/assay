"use client";

import type { SlackChannel } from "@assay/alerts";
import { Alert, Badge, Button, Card, Field, Input, Select, type BadgeTone } from "@assay/ui";
import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore, type FormEvent } from "react";
import { api, ApiError } from "../../lib/client/api";
import { formatDateTime } from "../../lib/format";

type Props = { orgSlug: string; canConnect: boolean; configured: boolean; channel: SlackChannel | null };

const STATUS: Record<SlackChannel["status"], { label: string; tone: BadgeTone }> = {
  pending: { label: "Checking…", tone: "accent" },
  active: { label: "Connected", tone: "pass" },
  error: { label: "Reconnect needed", tone: "critical" },
};

const never = () => () => undefined;
const browserZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

/** One Slack channel for drift alerts, the Monday digest and daily chain heads. The webhook is sent once and never shown back. */
export function SlackSection({ orgSlug, canConnect, configured, channel }: Props) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const url = `/api/v1/orgs/${encodeURIComponent(orgSlug)}/integrations/slack`;

  async function send(init: { method: string; body: unknown }) {
    setBusy(true);
    setError(null);
    try {
      await api(url, init);
      setEditing(false);
      router.refresh();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "That didn't save. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="slack-heading" className="flex flex-col gap-3">
      <h2 id="slack-heading" className="text-h2 font-semibold">
        Slack
      </h2>
      <Card className="flex flex-col gap-4 px-6 py-5">
        {channel ? (
          <div className="flex flex-wrap items-center gap-3" data-testid="slack-channel">
            <span className="text-body font-medium">{channel.label}</span>
            <Badge tone={STATUS[channel.status].tone}>{STATUS[channel.status].label}</Badge>
            <span className="text-dense text-ink-muted">
              Digest on Mondays at 09:00, {channel.timezone}.{channel.lastSentAt ? ` Last message ${formatDateTime(channel.lastSentAt)}.` : ""}
            </span>
          </div>
        ) : (
          <p className="text-body text-ink-muted">
            {!configured ? "Slack isn't set up on this Assay server yet." : canConnect ? "Drift alerts, a Monday digest and the daily evidence chain head, in one channel." : "No Slack channel yet. An owner or admin can connect one."}
          </p>
        )}
        {channel?.lastError ? <Alert tone="critical">{channel.lastError}</Alert> : null}
        {canConnect && configured ? (
          channel && !editing ? (
            <div className="flex gap-2">
              <Button size="sm" onClick={() => setEditing(true)} disabled={busy}>
                Replace
              </Button>
              <Button size="sm" variant="ghost" onClick={() => send({ method: "DELETE", body: {} })} disabled={busy}>
                Disconnect Slack
              </Button>
            </div>
          ) : (
            <ChannelForm channel={channel} busy={busy} onSave={(body) => send({ method: "PUT", body })} onCancel={channel ? () => setEditing(false) : null} />
          )
        ) : null}
        {error ? <Alert tone="critical">{error}</Alert> : null}
      </Card>
    </section>
  );
}

type FormProps = { channel: SlackChannel | null; busy: boolean; onSave: (body: { webhookUrl: string; label: string; timezone: string }) => void; onCancel: (() => void) | null };

function ChannelForm({ channel, busy, onSave, onCancel }: FormProps) {
  const [webhookUrl, setWebhookUrl] = useState("");
  const [label, setLabel] = useState(channel?.label ?? "");
  const [picked, setPicked] = useState(channel?.timezone ?? null);
  // The browser's zone is only known in the browser; the server renders UTC.
  const local = useSyncExternalStore(never, browserZone, () => "UTC");
  const timezone = picked ?? local;
  const zones = [...new Set([timezone, "UTC", ...Intl.supportedValuesOf("timeZone")])].sort();

  function submit(e: FormEvent) {
    e.preventDefault();
    onSave({ webhookUrl, label, timezone });
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" aria-label="Slack channel">
      <Field id="slack-webhook" label="Incoming webhook URL" hint="Slack: Apps, Incoming Webhooks, Add to Slack, pick the channel. Stored encrypted and never shown again.">
        <Input type="password" autoComplete="off" value={webhookUrl} onChange={(e) => setWebhookUrl(e.target.value)} required />
      </Field>
      <div className="flex flex-wrap gap-4">
        <Field id="slack-label" label="Channel name" hint="Shown here, e.g. #security" className="w-60">
          <Input value={label} onChange={(e) => setLabel(e.target.value)} maxLength={80} required />
        </Field>
        <Field id="slack-timezone" label="Time zone" hint="For the Monday 09:00 digest" className="w-60">
          <Select value={timezone} onChange={(e) => setPicked(e.target.value)} suppressHydrationWarning>
            {zones.map((z) => (
              <option key={z} value={z}>
                {z}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={busy || !webhookUrl.trim() || !label.trim()}>
          {busy ? "Saving…" : "Save and send a test"}
        </Button>
        {onCancel ? (
          <Button size="sm" variant="ghost" onClick={onCancel} disabled={busy}>
            Cancel
          </Button>
        ) : null}
      </div>
    </form>
  );
}
