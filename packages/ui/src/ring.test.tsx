import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Ring, ringGeometry } from "./ring";

function mockReducedMotion(matches: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn().mockImplementation((query: string) => ({
      matches,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  );
}

describe("ringGeometry", () => {
  it("clamps the fraction to 0..1", () => {
    expect(ringGeometry(150, 100, 48, 4).fraction).toBe(1);
    expect(ringGeometry(-5, 100, 48, 4).fraction).toBe(0);
    expect(ringGeometry(5, 0, 48, 4).fraction).toBe(1);
  });

  it("offsets the arc by the unfilled share of the circumference", () => {
    const { circumference, offset } = ringGeometry(25, 100, 48, 4);
    expect(offset).toBeCloseTo(circumference * 0.75);
  });
});

describe("Ring", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("exposes its value as a meter", () => {
    mockReducedMotion(false);
    render(<Ring value={17} max={20} label="CC6 controls passing" />);
    const meter = screen.getByRole("meter", { name: "CC6 controls passing" });
    expect(meter.getAttribute("aria-valuenow")).toBe("17");
    expect(meter.getAttribute("aria-valuemax")).toBe("20");
    expect(meter.textContent).toBe("85%");
  });

  it("transitions the arc on value change, keeping the same element", () => {
    mockReducedMotion(false);
    const { rerender } = render(<Ring value={40} label="Ready" />);
    const before = screen.getByTestId("ring-arc");
    expect(before.getAttribute("class")).toContain("transition-[stroke-dashoffset]");

    rerender(<Ring value={80} label="Ready" />);
    const after = screen.getByTestId("ring-arc");
    expect(after).toBe(before);
    expect(Number(after.getAttribute("stroke-dashoffset"))).toBeLessThan(Number(before.getAttribute("stroke-dasharray")) * 0.21);
  });

  it("fades instead of moving when reduced motion is requested", () => {
    mockReducedMotion(true);
    const { rerender } = render(<Ring value={40} label="Ready" />);
    const before = screen.getByTestId("ring-arc");
    expect(before.getAttribute("class")).toContain("animate-fade-in");
    expect(before.getAttribute("class")).not.toContain("transition-");

    rerender(<Ring value={80} label="Ready" />);
    expect(screen.getByTestId("ring-arc")).not.toBe(before);
  });
});
