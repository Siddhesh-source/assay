"use client";

import { Alert, Badge, Button, Card, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@assay/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, ApiError } from "../../lib/client/api";
import { formatDateTime } from "../../lib/format";
import type { DeadJob, QueueRow } from "../../lib/server/ops";

type Props = { queues: QueueRow[]; dead: DeadJob[] };

export function OpsView({ queues, dead }: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: "info" | "critical"; text: string } | null>(null);

  async function retry(job: DeadJob) {
    setBusy(job.id);
    setMessage(null);
    try {
      const { requeued } = await api<{ requeued: boolean }>("/api/v1/ops/jobs/retry", {
        method: "POST",
        body: { queue: job.queue, id: job.id },
      });
      setMessage({
        tone: "info",
        text: requeued ? `Sent ${job.queue} back to its queue.` : `A ${job.queue} job for the same key was already queued; it will do the work.`,
      });
      router.refresh();
    } catch (e) {
      setMessage({ tone: "critical", text: e instanceof ApiError ? e.message : "Retry didn't go through. Try again." });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-col gap-10">
      <div className="flex flex-col gap-2">
        <h1 className="text-h1 font-semibold">Ops</h1>
        <p className="text-body text-ink-muted">Queue health and jobs that failed every retry, across all orgs. Ids only.</p>
        <Link href="/ops/evals" className="text-body underline underline-offset-2">
          Agent evals
        </Link>
      </div>

      {message ? <Alert tone={message.tone}>{message.text}</Alert> : null}

      <section aria-labelledby="dead-heading" className="flex flex-col gap-3">
        <h2 id="dead-heading" className="text-h2 font-semibold">
          Dead-lettered jobs
        </h2>
        {dead.length === 0 ? (
          <Card className="px-6 py-8 text-center">
            <p className="text-body text-ink-muted">No dead-lettered jobs. Every job finished or is still retrying.</p>
          </Card>
        ) : (
          <Card>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Queue</TableHead>
                  <TableHead>Error</TableHead>
                  <TableHead>Payload</TableHead>
                  <TableHead className="text-right">Attempts</TableHead>
                  <TableHead>Failed</TableHead>
                  <TableHead className="w-0">
                    <span className="sr-only">Actions</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {dead.map((job) => (
                  <TableRow key={job.id} data-testid={`dead-${job.id}`}>
                    <TableCell className="font-mono text-mono">{job.queue}</TableCell>
                    <TableCell className="max-w-90">{job.error}</TableCell>
                    <TableCell className="font-mono text-mono text-ink-muted">
                      {job.payload.map(([k, v]) => (
                        <span key={k} className="block break-all">
                          {k}={v}
                        </span>
                      ))}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{job.attempts}</TableCell>
                    <TableCell className="whitespace-nowrap text-ink-muted">{formatDateTime(job.failedAt)}</TableCell>
                    <TableCell className="text-right">
                      <Button size="sm" onClick={() => retry(job)} disabled={busy !== null} aria-label={`Retry ${job.queue} job ${job.id}`}>
                        {busy === job.id ? "Retrying…" : "Retry"}
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        )}
      </section>

      <section aria-labelledby="queues-heading" className="flex flex-col gap-3">
        <h2 id="queues-heading" className="text-h2 font-semibold">
          Queues
        </h2>
        <Card>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Queue</TableHead>
                <TableHead className="text-right">Queued</TableHead>
                <TableHead className="text-right">Running</TableHead>
                <TableHead className="text-right">Failed recently</TableHead>
                <TableHead className="text-right">Dead</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {queues.map((q) => (
                <TableRow key={q.name} data-testid={`queue-${q.name}`}>
                  <TableCell className="font-mono text-mono">{q.name}</TableCell>
                  <TableCell className="text-right tabular-nums">{q.queued}</TableCell>
                  <TableCell className="text-right tabular-nums">{q.active}</TableCell>
                  <TableCell className="text-right tabular-nums">{q.failed}</TableCell>
                  <TableCell className="text-right">
                    {q.dead > 0 ? <Badge tone="critical">{q.dead}</Badge> : <span className="tabular-nums text-ink-muted">0</span>}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      </section>
    </div>
  );
}
