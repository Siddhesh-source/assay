import type { EvalResult } from "@assay/ai/eval-results";
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { EvalsView } from "./evals-view";

const run = (over: Partial<EvalResult>): EvalResult => ({ set: "injection", date: "2026-12-24", promptVersion: "3", model: "model-a", cases: 25, passed: true, scores: [{ label: "Behaviour unchanged", value: "25 of 25", bar: "100%" }], ...over });

describe("EvalsView", () => {
  it("shows prompt, model, score and bar for each run, and says when a bar was missed", () => {
    render(<EvalsView results={[run({}), run({ date: "2026-12-20", model: "model-b", promptVersion: "agent.a@1+skill@4 agent.b@2+skill@4", passed: false })]} />);
    const latest = within(screen.getByTestId("eval-2026-12-24-injection"));
    expect(latest.getByText("Injection")).toBeTruthy();
    expect(latest.getByText("model-a")).toBeTruthy();
    expect(latest.getByText("version 3")).toBeTruthy();
    expect(latest.getByText("Met")).toBeTruthy();
    const older = within(screen.getByTestId("eval-2026-12-20-injection"));
    expect(older.getByText("agent.b@2")).toBeTruthy();
    expect(older.getAllByText("skill@4")).toHaveLength(1);
    expect(older.getByText("Missed")).toBeTruthy();
  });

  it("says so when there are no runs", () => {
    render(<EvalsView results={[]} />);
    expect(screen.getByText(/No eval runs yet/)).toBeTruthy();
  });
});
