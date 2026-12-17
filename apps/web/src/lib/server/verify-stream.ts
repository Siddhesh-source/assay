import { writeAudit } from "@assay/auth";
import { withTenant } from "@assay/db";
import { chainLength, verifyChain, type ObjectStorage } from "@assay/ledger";

/** What the Verify button hears, in order: one start, some progress, one done. */
export type VerifyEvent =
  | { type: "start"; total: string }
  | { type: "progress"; seq: string }
  | { type: "done"; ok: true; head: { seq: string; hash: string } | null }
  | { type: "done"; ok: false; brokenAt: string; reason: string };

/** About this many progress events per run, however long the chain: enough to animate, cheap to send. */
const PROGRESS_EVENTS = 60;

type Deps = { storage: ObjectStorage; verify?: typeof verifyChain; length?: typeof chainLength };

/**
 * GET /ledger/verify as server-sent events. The whole chain is re-checked (rows and stored
 * payloads); the result is written to audit_log. Stops early if the client goes away.
 */
export function verifyStream(orgId: string, actorUserId: string, signal: AbortSignal, deps: Deps): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  const verify = deps.verify ?? verifyChain;
  const length = deps.length ?? chainLength;
  return new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: VerifyEvent) => {
        if (!signal.aborted) controller.enqueue(encoder.encode(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`));
      };
      try {
        const total = await length(orgId);
        send({ type: "start", total: total.toString() });
        const step = total > BigInt(PROGRESS_EVENTS) ? total / BigInt(PROGRESS_EVENTS) : 1n;
        const result = await verify(orgId, {
          storage: deps.storage,
          onProgress: (seq) => {
            if (seq % step === 0n || seq === total) send({ type: "progress", seq: seq.toString() });
          },
        });
        const done: VerifyEvent = result.ok
          ? { type: "done", ok: true, head: result.head ? { seq: result.head.seq.toString(), hash: result.head.hash.toString("hex") } : null }
          : { type: "done", ok: false, brokenAt: result.brokenAt.toString(), reason: result.reason };
        await withTenant(orgId, (tx) =>
          writeAudit(tx, { orgId, actorUserId, action: "ledger.verified", targetType: "ledger", targetId: orgId, details: done.ok ? { ok: true, seq: done.head?.seq ?? "0" } : { ok: false, brokenAt: done.brokenAt } }),
        );
        send(done);
      } catch (error) {
        console.error(JSON.stringify({ level: "error", msg: "ledger verify failed", orgId, error: error instanceof Error ? error.message : String(error) }));
        send({ type: "done", ok: false, brokenAt: "0", reason: "Verification couldn't finish. Try again; if it keeps failing, the evidence store may be unreachable." });
      } finally {
        if (!signal.aborted) controller.close();
      }
    },
  });
}
