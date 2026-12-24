import { CATALOGUE, FAILING_HEADLINES } from "@assay/views";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LandingPage } from "./landing-page";
import { SAMPLE_FAILING, SAMPLE_RECORDS } from "./sample";

const tests = [...CATALOGUE.values()];
const page = () => render(<LandingPage tests={tests} headlines={FAILING_HEADLINES} hashes={SAMPLE_RECORDS.map(() => "ab".repeat(32))} />);
afterEach(() => vi.useRealTimers());

describe("LandingPage", () => {
  it("has one h1 and sends people to sign in", () => {
    page();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    for (const link of screen.getAllByRole("link", { name: "Connect your first system" })) expect(link.getAttribute("href")).toBe("/sign-in");
  });

  it("lists every real check and explains the one pointed at", () => {
    page();
    const list = within(screen.getByRole("list", { name: "Every check" }));
    expect(list.getAllByRole("button")).toHaveLength(tests.length);
    for (const id of SAMPLE_FAILING) expect(CATALOGUE.has(id), id).toBe(true);
    fireEvent.click(list.getByRole("button", { name: CATALOGUE.get("GH-05")?.title }));
    expect(screen.getAllByText(FAILING_HEADLINES["GH-05"] ?? "").length).toBeGreaterThan(0);
  });

  it("lets a visitor approve the sample fix and see the check pass", () => {
    vi.useFakeTimers();
    page();
    const demo = within(screen.getByRole("region", { name: "Try Assay with sample data" }));
    expect(demo.getByRole("meter", { name: "Security controls passing" }).getAttribute("aria-valuenow")).toBe("15");
    fireEvent.click(demo.getByRole("button", { name: "Open finding" }));
    fireEvent.click(demo.getByRole("button", { name: "Approve and open PR" }));
    for (let i = 0; i < 4; i++) act(() => void vi.advanceTimersByTime(1200));
    expect(demo.getByText("Fixed. The check passes.")).toBeTruthy();
    fireEvent.click(demo.getByRole("button", { name: "Overview" }));
    expect(demo.getByRole("meter", { name: "Security controls passing" }).getAttribute("aria-valuenow")).toBe("16");
  });

  it("answers a buyer only where it has a source", () => {
    page();
    fireEvent.click(screen.getByRole("button", { name: /penetration test/ }));
    expect(screen.getByText("Left blank.")).toBeTruthy();
    expect(screen.queryByRole("list", { name: "Sources" })).toBeNull();
  });
});
