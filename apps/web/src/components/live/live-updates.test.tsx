import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

class FakeEventSource {
  static last: FakeEventSource | null = null;
  listeners = new Map<string, (e: MessageEvent<string>) => void>();
  closed = false;
  constructor(readonly url: string) {
    FakeEventSource.last = this;
  }
  addEventListener(type: string, fn: (e: MessageEvent<string>) => void) {
    this.listeners.set(type, fn);
  }
  close() {
    this.closed = true;
  }
  emit(type: string, data: unknown) {
    this.listeners.get(type)?.(new MessageEvent(type, { data: JSON.stringify(data) }));
  }
}

const { LiveUpdates, useLiveEvents } = await import("./live-updates");

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("EventSource", FakeEventSource);
  refresh.mockReset();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function Spy({ onEvent }: { onEvent: (e: unknown) => void }) {
  useLiveEvents(onEvent);
  return null;
}

describe("LiveUpdates", () => {
  it("listens to the org's stream and refreshes once per burst of events", () => {
    const seen = vi.fn();
    const { unmount } = render(
      <LiveUpdates orgSlug="acme">
        <Spy onEvent={seen} />
      </LiveUpdates>,
    );
    const source = FakeEventSource.last;
    expect(source?.url).toBe("/api/v1/orgs/acme/events");
    act(() => {
      source?.emit("run.finished", { type: "run.finished", ids: ["r1"], more: false });
      source?.emit("finding.changed", { type: "finding.changed", ids: ["f1"], more: false });
    });
    expect(seen).toHaveBeenCalledTimes(2);
    expect(seen).toHaveBeenLastCalledWith({ type: "finding.changed", ids: ["f1"], more: false });
    expect(refresh).not.toHaveBeenCalled();
    act(() => void vi.advanceTimersByTime(400));
    expect(refresh).toHaveBeenCalledTimes(1);

    unmount();
    expect(source?.closed).toBe(true);
  });
});
