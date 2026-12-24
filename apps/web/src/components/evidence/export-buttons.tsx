"use client";

import { Alert, Button } from "@assay/ui";
import { Download } from "lucide-react";
import { useState } from "react";
import { formatDate } from "../../lib/format";

/** The range an export covers: the explorer's dates, or the 30 days up to today (UTC). */
export function exportRange(from: string | null, to: string | null, today: Date = new Date()): { from: string; to: string } {
  const end = to ?? today.toISOString().slice(0, 10);
  if (from) return { from, to: end };
  const start = new Date(`${end}T00:00:00Z`);
  start.setUTCDate(start.getUTCDate() - 29);
  return { from: start.toISOString().slice(0, 10), to: end };
}

type Format = "csv" | "pdf";

/**
 * CSV and PDF of a date range. Fetched rather than linked, so a refusal (a range too large) is
 * shown here instead of downloading an error as a file.
 */
export function ExportButtons({ orgSlug, from, to }: { orgSlug: string; from: string | null; to: string | null }) {
  const range = exportRange(from, to);
  const [busy, setBusy] = useState<Format | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function download(format: Format) {
    setBusy(format);
    setError(null);
    try {
      const q = new URLSearchParams({ format, ...range });
      const response = await fetch(`/api/v1/orgs/${encodeURIComponent(orgSlug)}/evidence/export?${q}`);
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { error?: { message?: string } } | null;
        setError(body?.error?.message ?? "The export didn't finish. Try again.");
        return;
      }
      const url = URL.createObjectURL(await response.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = `assay-evidence-${orgSlug}-${range.from}-to-${range.to}.${format}`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setError("The export didn't finish: the connection dropped. Try again.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex w-full flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-auto text-dense text-ink-muted">
          Exports cover {formatDate(range.from)} to {formatDate(range.to)}.
        </span>
        {(["csv", "pdf"] as const).map((format) => (
          <Button key={format} size="sm" variant="secondary" onClick={() => download(format)} disabled={busy !== null}>
            <Download aria-hidden className="size-3.5" strokeWidth={1.5} />
            {busy === format ? "Exporting…" : `Export ${format.toUpperCase()}`}
          </Button>
        ))}
      </div>
      {error ? <Alert tone="critical">{error}</Alert> : null}
    </div>
  );
}
