import { CATALOGUE } from "@assay/views";
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { LandingPage } from "./landing-page";
import { SAMPLE_FAILING, SAMPLE_RECORDS } from "./sample";

const tests = [...CATALOGUE.values()];

describe("LandingPage", () => {
  it("shows every real check once, and says which need work", () => {
    render(<LandingPage tests={tests} hashes={SAMPLE_RECORDS.map(() => "ab".repeat(32))} />);
    const lists = ["AWS checks", "GitHub checks", "Google Workspace checks"].flatMap((name) => within(screen.getByRole("region", { name })).getAllByRole("listitem"));
    expect(lists).toHaveLength(tests.length);
    for (const id of SAMPLE_FAILING) expect(CATALOGUE.has(id), id).toBe(true);
    expect(screen.getAllByText("Needs work")).toHaveLength(SAMPLE_FAILING.length);
  });

  it("has one h1 and sends people to sign in", () => {
    render(<LandingPage tests={tests} hashes={[]} />);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    for (const link of screen.getAllByRole("link", { name: "Connect your first system" })) expect(link.getAttribute("href")).toBe("/sign-in");
  });
});
