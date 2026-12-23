import { sql } from "drizzle-orm";
import pg from "pg";
import { z } from "zod";
import type { Tx } from "./client";

/** docs/tdd.md "Realtime": Postgres LISTEN/NOTIFY feeds the app's server-sent events. */
export const EVENTS_CHANNEL = "assay_events";
export const EVENT_TYPES = ["run.finished", "finding.changed", "remediation.updated", "policy.updated", "questionnaire.updated", "slack.updated"] as const;
export type EventType = (typeof EVENT_TYPES)[number];

/** Ids only, never content: every app_user session can LISTEN on the channel. */
export const AppEvent = z.object({ orgId: z.uuid(), type: z.enum(EVENT_TYPES), ids: z.array(z.uuid()).max(100), more: z.boolean() });
export type AppEvent = z.infer<typeof AppEvent>;

const MAX_IDS = 100; // NOTIFY payloads are capped at 8000 bytes.

/** Sends an event when the caller's transaction commits; a rollback sends nothing. */
export async function notifyEvent(tx: Tx, event: { orgId: string; type: EventType; ids: string[] }): Promise<void> {
  const payload: AppEvent = { orgId: event.orgId, type: event.type, ids: event.ids.slice(0, MAX_IDS), more: event.ids.length > MAX_IDS };
  await tx.execute(sql`select pg_notify(${EVENTS_CHANNEL}, ${JSON.stringify(payload)})`);
}

/**
 * One dedicated connection that LISTENs and hands each valid event to `onEvent`. Reconnects after a
 * dropped connection; events sent while it was down are missed, which only delays a refresh.
 */
export async function listenEvents(url: string, onEvent: (event: AppEvent) => void, opts: { retryMs?: number; onError?: (error: Error) => void } = {}): Promise<{ close: () => Promise<void> }> {
  let closed = false;
  let client: pg.Client | null = null;

  const connect = async (): Promise<void> => {
    const c = new pg.Client({ connectionString: url });
    c.on("notification", (msg) => {
      if (msg.channel !== EVENTS_CHANNEL || !msg.payload) return;
      try {
        const parsed = AppEvent.safeParse(JSON.parse(msg.payload));
        if (parsed.success) onEvent(parsed.data);
      } catch {
        // A malformed payload isn't ours; ignore it.
      }
    });
    c.on("error", (error) => {
      opts.onError?.(error);
      void c.end().catch(() => undefined);
      if (!closed) setTimeout(() => void connect().catch((e: Error) => opts.onError?.(e)), opts.retryMs ?? 2000);
    });
    await c.connect();
    await c.query(`listen ${EVENTS_CHANNEL}`);
    client = c;
  };

  await connect();
  return {
    close: async () => {
      closed = true;
      await client?.end();
    },
  };
}
