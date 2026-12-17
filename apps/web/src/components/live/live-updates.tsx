"use client";

import { useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { LIVE_EVENT_TYPES, type LiveEvent } from "../../lib/live-events";

type Handler = (event: LiveEvent) => void;
const LiveContext = createContext<{ subscribe: (h: Handler) => () => void } | null>(null);

/** Calls `handler` for each live event while mounted (e.g. a drawer refetching its finding). */
export function useLiveEvents(handler: Handler): void {
  const ctx = useContext(LiveContext);
  const ref = useRef(handler);
  useEffect(() => {
    ref.current = handler;
  });
  useEffect(() => ctx?.subscribe((e) => ref.current(e)), [ctx]);
}

/**
 * One EventSource per tab (TDD "Frontend architecture"). Each burst of events re-renders the server
 * components once, after things settle, so a run that changes 20 findings costs one refresh.
 */
export function LiveUpdates({ orgSlug, children, debounceMs = 400 }: { orgSlug: string; children: ReactNode; debounceMs?: number }) {
  const router = useRouter();
  const handlers = useRef(new Set<Handler>());

  useEffect(() => {
    if (typeof EventSource === "undefined") return;
    const source = new EventSource(`/api/v1/orgs/${encodeURIComponent(orgSlug)}/events`);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onEvent = (message: MessageEvent<string>) => {
      try {
        const event = JSON.parse(message.data) as LiveEvent;
        for (const h of handlers.current) h(event);
      } catch {
        return;
      }
      clearTimeout(timer);
      timer = setTimeout(() => router.refresh(), debounceMs);
    };
    for (const type of LIVE_EVENT_TYPES) source.addEventListener(type, onEvent as EventListener);
    return () => {
      clearTimeout(timer);
      source.close();
    };
  }, [orgSlug, router, debounceMs]);

  const [value] = useState(() => ({
    subscribe: (h: Handler) => {
      handlers.current.add(h);
      return () => void handlers.current.delete(h);
    },
  }));
  return <LiveContext.Provider value={value}>{children}</LiveContext.Provider>;
}
