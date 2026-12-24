// @vitest-environment node
import { EVENT_TYPES, type AppEvent } from "@assay/db";
import { describe, expect, it, vi } from "vitest";
import { LIVE_EVENT_TYPES } from "../live-events";
import { createEventHub, eventStream } from "./events";

const A = "0190f4c0-0000-7000-8000-00000000000a";
const B = "0190f4c0-0000-7000-8000-00000000000b";
const ID = "0190f4c0-0000-7000-8000-000000000001";
const event = (orgId: string, type: AppEvent["type"] = "finding.changed"): AppEvent => ({ orgId, type, ids: [ID], more: false });

function hubWithSource() {
  let dispatch: (e: AppEvent) => void = () => {};
  const start = vi.fn(async (d: (e: AppEvent) => void) => {
    dispatch = d;
  });
  return { hub: createEventHub(start), start, emit: (e: AppEvent) => dispatch(e) };
}

describe("event hub", () => {
  it("starts one listener and delivers each event only to its own org", async () => {
    const { hub, start, emit } = hubWithSource();
    const a = vi.fn();
    const b = vi.fn();
    const offA = await hub.subscribe(A, a);
    await hub.subscribe(B, b);
    emit(event(A));
    expect(a).toHaveBeenCalledWith(event(A));
    expect(b).not.toHaveBeenCalled();
    expect(start).toHaveBeenCalledTimes(1);
    offA();
    emit(event(A));
    expect(a).toHaveBeenCalledTimes(1);
    expect(hub.subscribers(A)).toBe(0);
  });

  it("retries the listener for the next subscriber after a failed start", async () => {
    const start = vi.fn().mockRejectedValueOnce(new Error("db down")).mockResolvedValueOnce(undefined);
    const hub = createEventHub(start);
    await expect(hub.subscribe(A, () => {})).rejects.toThrow("db down");
    await expect(hub.subscribe(A, () => {})).resolves.toBeTypeOf("function");
    expect(start).toHaveBeenCalledTimes(2);
  });

  it("uses the same event names on the client as the server", () => {
    expect([...LIVE_EVENT_TYPES]).toEqual([...EVENT_TYPES]);
  });
});

describe("eventStream", () => {
  it("writes this org's events as SSE without the org id, and unsubscribes on abort", async () => {
    const { hub, emit } = hubWithSource();
    const abort = new AbortController();
    const reader = eventStream(hub, A, abort.signal).getReader();
    const decoder = new TextDecoder();
    const read = async () => decoder.decode((await reader.read()).value);

    expect(await read()).toBe(": connected\nretry: 5000\n\n");
    await vi.waitFor(() => expect(hub.subscribers(A)).toBe(1));
    emit(event(B));
    emit(event(A, "run.finished"));
    const chunk = await read();
    expect(chunk).toBe(`event: run.finished\ndata: ${JSON.stringify({ type: "run.finished", ids: [ID], more: false })}\n\n`);
    expect(chunk).not.toContain(A);

    abort.abort();
    expect(hub.subscribers(A)).toBe(0);
    expect((await reader.read()).done).toBe(true);
  });

  it("sends a heartbeat comment", async () => {
    const { hub } = hubWithSource();
    const reader = eventStream(hub, A, new AbortController().signal, 20).getReader();
    await reader.read();
    expect(new TextDecoder().decode((await reader.read()).value)).toBe(": heartbeat\n\n");
    await reader.cancel();
    expect(hub.subscribers(A)).toBe(0);
  });

  it("ends after its lifetime and unsubscribes, so access is checked again on reconnect", async () => {
    const { hub } = hubWithSource();
    const reader = eventStream(hub, A, new AbortController().signal, 1000, 20).getReader();
    let done = false;
    while (!done) done = (await reader.read()).done;
    expect(hub.subscribers(A)).toBe(0);
  });
});
