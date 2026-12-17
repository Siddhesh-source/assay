import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { VerifyEvent } from "../../lib/server/verify-stream";
import { ChainView, SWEEP_MS, type ChainBlock } from "./chain-view";

class FakeEventSource {
  static last: FakeEventSource | null = null;
  readonly listeners = new Map<string, (e: MessageEvent<string>) => void>();
  onerror: (() => void) | null = null;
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
  emit(event: VerifyEvent) {
    act(() => this.listeners.get(event.type)?.(new MessageEvent(event.type, { data: JSON.stringify(event) })));
  }
}

let reduced = false;
beforeEach(() => {
  reduced = false;
  vi.useFakeTimers();
  vi.stubGlobal("EventSource", FakeEventSource);
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: reduced && query.includes("reduce"), media: query, addEventListener: () => {}, removeEventListener: () => {} }));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const blocks: ChainBlock[] = [5, 6, 7, 8].map((n) => ({ seq: String(n), hash: String(n).repeat(64), testId: "AWS-05" }));
const states = () => blocks.map((b) => screen.getByTestId(`block-${b.seq}`).getAttribute("data-state"));
/** Lets `ms` pass one sweep step at a time, committing each tick like a browser frame would. */
const elapse = (ms: number) => {
  const step = SWEEP_MS / blocks.length;
  for (let t = 0; t < ms; t += step) act(() => vi.advanceTimersByTime(step));
};
const verify = () => {
  fireEvent.click(screen.getByRole("button", { name: "Verify" }));
  return FakeEventSource.last as FakeEventSource;
};

describe("ChainView", () => {
  it("hides Verify from roles that can't verify", () => {
    render(<ChainView orgSlug="acme" blocks={blocks} canVerify={false} />);
    expect(screen.queryByRole("button", { name: "Verify" })).toBeNull();
  });

  it("ticks blocks in order as the server confirms them, within the sweep cap", () => {
    render(<ChainView orgSlug="acme" blocks={blocks} canVerify />);
    const es = verify();
    expect(es.url).toBe("/api/v1/orgs/acme/ledger/verify");
    es.emit({ type: "start", total: "8" });
    es.emit({ type: "progress", seq: "6" });
    expect(screen.getByTestId("verify-status").textContent).toBe("Verifying… 6 of 8 records");
    elapse(SWEEP_MS);
    // Only what the server confirmed: 5 and 6, never ahead of it.
    expect(states()).toEqual(["verified", "verified", "unverified", "unverified"]);
    es.emit({ type: "progress", seq: "8" });
    es.emit({ type: "done", ok: true, head: { seq: "8", hash: "8".repeat(64) } });
    elapse(SWEEP_MS / blocks.length);
    expect(states()).toEqual(["verified", "verified", "verified", "unverified"]);
    elapse(SWEEP_MS);
    expect(states()).toEqual(["verified", "verified", "verified", "verified"]);
    expect(screen.getByTestId("verify-status").textContent).toBe("All 8 records verified. Nothing has changed since it was recorded.");
    expect(es.closed).toBe(true);
  });

  it("finishes the whole sweep within the cap, however fast the server was", () => {
    render(<ChainView orgSlug="acme" blocks={blocks} canVerify />);
    const es = verify();
    es.emit({ type: "start", total: "8" });
    es.emit({ type: "done", ok: true, head: null });
    elapse(SWEEP_MS);
    expect(states().every((s) => s === "verified")).toBe(true);
  });

  it("ticks at once under reduced motion", () => {
    reduced = true;
    render(<ChainView orgSlug="acme" blocks={blocks} canVerify />);
    const es = verify();
    es.emit({ type: "start", total: "8" });
    es.emit({ type: "done", ok: true, head: null });
    expect(states().every((s) => s === "verified")).toBe(true);
  });

  it("highlights the broken block and says why", () => {
    render(<ChainView orgSlug="acme" blocks={blocks} canVerify />);
    const es = verify();
    es.emit({ type: "start", total: "8" });
    es.emit({ type: "done", ok: false, brokenAt: "7", reason: "Its stored payload has changed since it was recorded." });
    elapse(SWEEP_MS);
    expect(states()).toEqual(["verified", "verified", "broken", "unverified"]);
    expect(screen.getByText("Chain broken at record #7.").parentElement?.textContent).toContain("Its stored payload has changed");
  });

  it("says so when the connection drops mid-run", () => {
    render(<ChainView orgSlug="acme" blocks={blocks} canVerify />);
    const es = verify();
    act(() => es.onerror?.());
    expect(screen.getByText(/connection dropped/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Verify" })).toBeTruthy();
  });
});
