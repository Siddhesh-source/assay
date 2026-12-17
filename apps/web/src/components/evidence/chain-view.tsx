"use client";

import { Alert, Button, Card, cn, HashChip, useReducedMotion } from "@assay/ui";
import { Check, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { VerifyEvent } from "../../lib/server/verify-stream";

export type ChainBlock = { seq: string; hash: string; testId: string };

/** The whole sweep, however many blocks are on screen (TDD "The chain"). */
export const SWEEP_MS = 1200;

type Run =
  | { phase: "idle" }
  | { phase: "running"; total: bigint; confirmed: bigint }
  | { phase: "ok"; total: bigint; confirmed: bigint }
  | { phase: "broken"; total: bigint; confirmed: bigint; brokenAt: bigint; reason: string }
  | { phase: "error"; message: string };

const count = (n: bigint) => n.toLocaleString("en-US");

/**
 * The newest records as a vertical chain of hash blocks, oldest of them at the top. Verify
 * re-checks the whole chain on the server (SSE); blocks tick in order as the server confirms
 * them, at most SWEEP_MS for the whole sweep, at once under reduced motion.
 */
export function ChainView({ orgSlug, blocks, canVerify }: { orgSlug: string; blocks: ChainBlock[]; canVerify: boolean }) {
  const reduced = useReducedMotion();
  const [run, setRun] = useState<Run>({ phase: "idle" });
  const [shown, setShown] = useState(0);
  const source = useRef<EventSource | null>(null);

  useEffect(() => () => source.current?.close(), []);

  // How many on-screen blocks the server has confirmed so far.
  const confirmed = "confirmed" in run ? run.confirmed : 0n;
  const target = blocks.filter((b) => BigInt(b.seq) <= confirmed).length;
  useEffect(() => {
    if (reduced || shown >= target) return;
    const timer = setTimeout(() => setShown((n) => Math.min(n + 1, target)), SWEEP_MS / Math.max(blocks.length, 1));
    return () => clearTimeout(timer);
  }, [reduced, shown, target, blocks.length]);
  const ticked = reduced ? target : Math.min(shown, target);

  function verify() {
    source.current?.close();
    setShown(0);
    setRun({ phase: "running", total: 0n, confirmed: 0n });
    const es = new EventSource(`/api/v1/orgs/${encodeURIComponent(orgSlug)}/ledger/verify`);
    source.current = es;
    const on = (type: VerifyEvent["type"], fn: (event: VerifyEvent) => void) =>
      es.addEventListener(type, (e) => fn(JSON.parse((e as MessageEvent<string>).data) as VerifyEvent));
    on("start", (e) => e.type === "start" && setRun({ phase: "running", total: BigInt(e.total), confirmed: 0n }));
    on("progress", (e) => e.type === "progress" && setRun((r) => (r.phase === "running" ? { ...r, confirmed: BigInt(e.seq) } : r)));
    on("done", (e) => {
      es.close();
      if (e.type !== "done") return;
      setRun((r) => {
        const total = "total" in r ? r.total : 0n;
        return e.ok ? { phase: "ok", total, confirmed: total } : { phase: "broken", total, confirmed: BigInt(e.brokenAt) - 1n, brokenAt: BigInt(e.brokenAt), reason: e.reason };
      });
    });
    es.onerror = () => {
      es.close();
      setRun((r) => (r.phase === "running" ? { phase: "error", message: "Verification stopped: the connection dropped. Try again." } : r));
    };
  }

  const broken = run.phase === "broken" ? run.brokenAt.toString() : null;
  const status =
    run.phase === "running"
      ? run.total > 0n
        ? `Verifying… ${count(run.confirmed)} of ${count(run.total)} records`
        : "Verifying…"
      : run.phase === "ok"
        ? run.total > 0n
          ? `All ${count(run.total)} records verified. Nothing has changed since it was recorded.`
          : "The chain is empty; there is nothing to verify yet."
        : null;

  return (
    <Card className="flex flex-col gap-4 p-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-body font-semibold">Chain</h2>
        {canVerify ? (
          <Button size="sm" variant="secondary" onClick={verify} disabled={run.phase === "running"}>
            {run.phase === "running" ? "Verifying…" : "Verify"}
          </Button>
        ) : null}
      </div>
      <p className="text-dense text-ink-muted">Each record hashes the one before it, so changing or deleting any record breaks every hash after it.</p>

      {blocks.length === 0 ? (
        <p className="text-dense text-ink-muted">No records yet.</p>
      ) : (
        <ol aria-label="Newest records in the chain" className="flex flex-col">
          {blocks.map((b, i) => {
            const isBroken = b.seq === broken;
            const ok = i < ticked && !isBroken;
            return (
              <li key={b.seq} data-testid={`block-${b.seq}`} data-state={isBroken ? "broken" : ok ? "verified" : "unverified"} className="flex flex-col items-stretch">
                {i > 0 ? <span aria-hidden className={cn("mx-auto h-3 w-px", ok ? "bg-pass" : "bg-line")} /> : null}
                <div
                  className={cn(
                    "flex items-center gap-3 rounded-card border px-3 py-2 transition-colors duration-150 motion-reduce:transition-none",
                    isBroken ? "border-critical text-critical" : ok ? "border-pass/50" : "border-line",
                  )}
                >
                  <span className="w-12 font-mono text-mono tabular-nums">#{b.seq}</span>
                  <HashChip hash={b.hash} label={`Record ${b.seq} hash`} />
                  <span className="ml-auto flex items-center">
                    {isBroken ? (
                      <X aria-label="Broken" className="size-4" strokeWidth={2} />
                    ) : ok ? (
                      <Check aria-label="Verified" className="size-4 text-pass" strokeWidth={2} />
                    ) : null}
                  </span>
                </div>
              </li>
            );
          })}
        </ol>
      )}

      <p role="status" data-testid="verify-status" className="text-dense text-ink-muted tabular-nums">
        {status}
      </p>
      {run.phase === "broken" ? (
        <Alert tone="critical">
          <span className="font-medium">Chain broken at record #{run.brokenAt.toString()}.</span> {run.reason}
        </Alert>
      ) : null}
      {run.phase === "error" ? <Alert tone="critical">{run.message}</Alert> : null}
    </Card>
  );
}
