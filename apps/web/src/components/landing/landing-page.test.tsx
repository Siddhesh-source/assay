import { evalResults } from "@assay/ai/eval-results";
import { CATALOGUE, FAILING_HEADLINES } from "@assay/views";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LandingPage } from "./landing-page";
import { SAMPLE_FAILING, SAMPLE_RECORDS } from "./sample";

const tests = [...CATALOGUE.values()];
const page = () => render(<LandingPage tests={tests} headlines={FAILING_HEADLINES} hashes={SAMPLE_RECORDS.map(() => "ab".repeat(32))} evals={evalResults} />);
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

  it("shows who caught a made-up claim, and what became of it", () => {
    page();
    const steps = () => within(screen.getByRole("list", { name: "How it was checked" }));
    expect(steps().getByText("Stopped. No evidence mentions eu-west-1.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "We rotate all of our access keys." }));
    expect(steps().getByText(/^Contradicted\./)).toBeTruthy();
    expect(screen.getByText("One of our 6 access keys is older than 90 days.")).toBeTruthy();
  });

  it("publishes the latest score of every eval set", () => {
    page();
    const table = within(screen.getByRole("table", { name: "How the agents score" }));
    expect(table.getAllByRole("row")).toHaveLength(6);
    for (const set of new Set(evalResults.map((e) => e.set))) expect(table.getAllByText(evalResults.find((e) => e.set === set)?.scores[0]?.value ?? "").length).toBeGreaterThan(0);
  });

  it("answers a buyer only where it has a source", () => {
    page();
    fireEvent.click(screen.getByRole("button", { name: /penetration test/ }));
    expect(screen.getByText("Left blank.")).toBeTruthy();
    expect(screen.queryByRole("list", { name: "Sources" })).toBeNull();
  });
});
