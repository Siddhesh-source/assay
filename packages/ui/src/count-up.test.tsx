import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { CountUp } from "./count-up";

beforeEach(() => void vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance"] }));
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
const seen = (c: HTMLElement) => c.querySelector("[aria-hidden]")?.textContent;
const spoken = (c: HTMLElement) => c.querySelector(".sr-only")?.textContent;

it("starts at its value, then ticks to a new one while screen readers get the result at once", () => {
  const { container, rerender } = render(<CountUp value={0} />);
  expect(seen(container)).toBe("0");
  rerender(<CountUp value={18} />);
  expect(spoken(container)).toBe("18");
  act(() => void vi.advanceTimersByTime(200));
  expect(Number(seen(container))).toBeGreaterThan(0);
  expect(Number(seen(container))).toBeLessThan(18);
  act(() => void vi.advanceTimersByTime(1200));
  expect(seen(container)).toBe("18");
});

it("changes at once with reduced motion", () => {
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} }));
  const { container, rerender } = render(<CountUp value={2} />);
  rerender(<CountUp value={9} />);
  expect(seen(container)).toBe("9");
});
