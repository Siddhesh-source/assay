import type { Readiness } from "@assay/views";
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { OverviewView } from "./overview-view";

const now = new Date("2026-12-17T12:00:00Z");
const base: Readiness = {
  integrations: 2,
  lastRunAt: "2026-12-17T11:48:00Z",
  controls: { passing: 7, total: 10 },
  urgentOpen: 2,
  openFindings: 5,
  evidenceDays: 12,
  families: [
    { id: "CC6", name: "Access", passing: 4, total: 6, trend: [null, 0.5, 0.67] },
    { id: "CC7", name: "Monitoring", passing: 3, total: 4, trend: [0.75] },
    { id: "CC8", name: "Change management", passing: 0, total: 0, trend: [null] },
  ],
  pinned: {
    id: "0190f4c0-0000-7000-8000-000000000001",
    testId: "AWS-01",
    title: "Root account has MFA",
    headline: "The root account can sign in without MFA",
    resourceRef: "arn:aws:iam::123456789012:root",
    severity: "critical",
    status: "open",
    firstSeenAt: "2026-12-16T00:00:00Z",
    explained: true, why: null, effort: null,
    fixable: false,
  },
};

const view = (r: Partial<Readiness>, canConnect = true) => render(<OverviewView orgSlug="acme" readiness={{ ...base, ...r }} now={now} canConnect={canConnect} />);

describe("OverviewView", () => {
  it("pins the most urgent finding as the one loud thing and links to it", () => {
    const { container } = view({});
    expect(screen.getByText("Last checked 12 minutes ago.")).toBeTruthy();
    const pinned = screen.getByTestId("pinned-finding");
    expect(within(pinned).getByText("The root account can sign in without MFA")).toBeTruthy();
    expect(within(pinned).getByRole("link", { name: "Open finding" }).getAttribute("href")).toBe("/acme/findings?f=0190f4c0-0000-7000-8000-000000000001");
    // Nothing else on the page uses the critical colour.
    const loud = [...container.querySelectorAll("[class*='critical']")].filter((el) => !pinned.contains(el) && el !== pinned);
    expect(loud).toHaveLength(0);
  });

  it("shows the three readings and each family's trend", () => {
    view({});
    expect(screen.getByRole("meter", { name: "Security controls passing" }).getAttribute("aria-valuenow")).toBe("7");
    expect(screen.getByRole("meter", { name: "Open critical or high findings" }).textContent).toContain("2");
    expect(screen.getByText("2 of 5 open findings.")).toBeTruthy();
    expect(screen.getByRole("meter", { name: "Days of continuous evidence" }).getAttribute("aria-valuemax")).toBe("90");
    expect(screen.getByText("4 of 6 passing")).toBeTruthy();
    expect(screen.getByText("No checks yet")).toBeTruthy();
    expect(screen.getByRole("img", { name: "Access passing, last 14 days: 50% to 67%" })).toBeTruthy();
  });

  it("says when nothing needs attention", () => {
    view({ pinned: null, urgentOpen: 0, openFindings: 0 });
    expect(screen.getByText("Nothing needs attention right now.")).toBeTruthy();
    expect(screen.getByText("No open findings.")).toBeTruthy();
  });

  it("guides a new org to connect, or to ask an admin", () => {
    const { unmount } = view({ integrations: 0, lastRunAt: null });
    expect(screen.getByRole("heading", { name: "Nothing connected yet." })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Connect a system" }).getAttribute("href")).toBe("/acme/setup");
    unmount();
    view({ integrations: 0, lastRunAt: null }, false);
    expect(screen.queryByRole("link", { name: "Connect a system" })).toBeNull();
    expect(screen.getByText(/An owner or admin connects your systems/)).toBeTruthy();
  });

  it("waits for the first scan", () => {
    view({ lastRunAt: null });
    expect(screen.getByRole("heading", { name: "Your first scan is running." })).toBeTruthy();
  });
});
