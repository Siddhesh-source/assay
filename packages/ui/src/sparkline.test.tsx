import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Sparkline, sparklineSegments, sparklineSummary } from "./sparkline";
import { SeverityDot } from "./severity-dot";

describe("Sparkline", () => {
  it("breaks the line at gaps and clamps values to the box", () => {
    expect(sparklineSegments([null, 1, 0.5, null, 0, 2], 10, 10, 0)).toEqual(["2.0,0.0 4.0,5.0", "8.0,10.0 10.0,0.0"]);
    expect(sparklineSegments([null, null], 10, 10)).toEqual([]);
  });

  it("names the trend in plain words", () => {
    expect(sparklineSummary("Access passing", [null, 0.5, 1])).toBe("Access passing: 50% to 100%");
    expect(sparklineSummary("Access passing", [1, 1])).toBe("Access passing: 100% throughout");
    expect(sparklineSummary("Access passing", [null])).toBe("Access passing: no data yet");
  });

  it("renders an image with that summary and dots the latest point", () => {
    render(<Sparkline values={[0.2, 0.4, null, 0.9]} label="Monitoring passing" />);
    expect(screen.getByRole("img", { name: "Monitoring passing: 20% to 90%" })).toBeTruthy();
    expect(screen.getByTestId("sparkline-last").getAttribute("cy")).toBe("4");
  });
});

describe("SeverityDot", () => {
  it("keeps the critical colour for critical and high only", () => {
    render(
      <>
        <SeverityDot severity="critical" />
        <SeverityDot severity="high" />
        <SeverityDot severity="medium" />
        <SeverityDot severity="low" />
      </>,
    );
    const classes = (name: string) => screen.getByRole("img", { name }).className;
    expect(classes("Critical severity")).toContain("bg-critical");
    expect(classes("High severity")).toContain("border-critical");
    expect(classes("Medium severity")).not.toContain("critical");
    expect(classes("Low severity")).not.toContain("critical");
  });
});
