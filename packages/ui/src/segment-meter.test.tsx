import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SegmentMeter } from "./segment-meter";

const filled = (el: HTMLElement) => el.querySelectorAll("[data-filled='true']").length;

describe("SegmentMeter", () => {
  it("draws one segment per item and says the count", () => {
    render(<SegmentMeter label="Checks passing" value={5} max={8} />);
    const meter = screen.getByRole("meter", { name: "Checks passing" });
    expect(meter.querySelectorAll("[data-filled]")).toHaveLength(8);
    expect(filled(meter)).toBe(5);
    expect(meter.getAttribute("aria-valuetext")).toBe("5 of 8");
  });

  it("never fills past the total", () => {
    render(<SegmentMeter label="Over" value={9} max={3} />);
    const meter = screen.getByRole("meter", { name: "Over" });
    expect(filled(meter)).toBe(3);
    expect(meter.getAttribute("aria-valuenow")).toBe("3");
  });

  it("draws one length when segments would be slivers", () => {
    render(<SegmentMeter label="Days" value={45} max={90} />);
    const bar = screen.getByRole("meter", { name: "Days" }).querySelector("[style]");
    expect(bar?.getAttribute("style")).toContain("50%");
  });
});
