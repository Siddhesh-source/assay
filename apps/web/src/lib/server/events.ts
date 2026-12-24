import { listenEvents, type AppEvent } from "@assay/db";
import { env } from "./env";

type Listener = (event: AppEvent) => void;
type Start = (dispatch: Listener) => Promise<unknown>;

/** Fans one LISTEN connection out to the open streams, by org. Starts on the first subscriber. */
export function createEventHub(start: Start) {
  const byOrg = new Map<string, Set<Listener>>();
  let started: Promise<unknown> | null = null;
  const dispatch: Listener = (event) => {
    for (const listener of byOrg.get(event.orgId) ?? []) listener(event);
  };
  return {
    async subscribe(orgId: string, listener: Listener): Promise<() => void> {
      started ??= start(dispatch).catch((error: unknown) => {
        started = null; // let the next subscriber try again
        throw error;
      });
      await started;
      const set = byOrg.get(orgId) ?? new Set();
      set.add(listener);
      byOrg.set(orgId, set);
      return () => {
        set.delete(listener);
        if (set.size === 0) byOrg.delete(orgId);
      };
    },
    subscribers: (orgId: string) => byOrg.get(orgId)?.size ?? 0,
  };
}
export type EventHub = ReturnType<typeof createEventHub>;

const store = globalThis as { __assayEventHub?: EventHub };

export function getEventHub(): EventHub {
  store.__assayEventHub ??= createEventHub((dispatch) =>
    listenEvents(env().DATABASE_URL, dispatch, { onError: (error) => console.error("event listener error", error.message) }),
  );
  return store.__assayEventHub;
}

const HEARTBEAT_MS = 25_000;
/** The browser reconnects by itself, and access is checked again then. */
export const STREAM_LIFE_MS = 10 * 60_000;

/**
 * A server-sent event stream of one org's events: ids only, the org never echoed. A comment line
 * every 25 s keeps proxies from closing it; aborting the request unsubscribes. The stream ends after
 * ten minutes, so someone removed from the org stops hearing from it.
 */
export function eventStream(hub: EventHub, orgId: string, signal: AbortSignal, heartbeatMs = HEARTBEAT_MS, lifeMs = STREAM_LIFE_MS): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  let cleanup = () => {};
  return new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (text: string) => {
        try {
          controller.enqueue(encoder.encode(text));
        } catch {
          cleanup();
        }
      };
      send(": connected\nretry: 5000\n\n");
      const unsubscribe = await hub.subscribe(orgId, (e) => send(`event: ${e.type}\ndata: ${JSON.stringify({ type: e.type, ids: e.ids, more: e.more })}\n\n`));
      const beat = setInterval(() => send(": heartbeat\n\n"), heartbeatMs);
      const end = () => {
        cleanup();
        try {
          controller.close();
        } catch {
          // already closed
        }
      };
      const life = setTimeout(end, lifeMs);
      cleanup = () => {
        clearInterval(beat);
        clearTimeout(life);
        unsubscribe();
        cleanup = () => {};
      };
      if (signal.aborted) cleanup();
      signal.addEventListener("abort", end);
    },
    cancel() {
      cleanup();
    },
  });
}
