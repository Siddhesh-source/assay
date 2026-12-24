import type { FindingDetail, FindingRow, Readiness } from "@assay/views";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { headline, OverviewView } from "./overview-view";
import { TrendChart, trendPoints } from "./trend-chart";

const now = new Date("2026-12-17T12:00:00Z");
const finding = (n: number, over: Partial<FindingRow> = {}): FindingRow => ({
  id: `0190f4c0-0000-7000-8000-00000000000${n}`,
  testId: `AWS-0${n}`,
  title: "Root account has MFA",
  headline: `Finding ${n}`,
  resourceRef: "arn:aws:iam::123456789012:root",
  severity: "critical",
  status: "open",
  firstSeenAt: "2026-12-16T00:00:00Z",
  explained: true,
  why: "Anyone with the password owns the account.",
  effort: "minutes",
  fixable: false,
  ...over,
});
const next: FindingDetail = {
  ...finding(1, { headline: "The root account can sign in without MFA" }),
  criteria: ["CC6.1"],
  fix: null,
  explanation: { headline: "x", why_it_matters: "x", what_we_saw: "The root user has no MFA device.", auditor_angle: "x", effort: "minutes" },
  explainedAt: null,
  observed: { status: "ok", values: { mfa: false, keys: { active: 1 } } },
  evidence: [{ id: "e1", seq: "42", hash: "ab".repeat(32), recordedAt: "2026-12-17T10:00:00Z", run: "latest" }],
  history: [],
};
const base: Readiness = {
  integrations: 2,
  lastRunAt: "2026-12-17T11:48:00Z",
  controls: { passing: 7, total: 10 },
  urgentOpen: 2,
  openFindings: 2,
  evidenceDays: 12,
  families: [
    { id: "CC6", name: "Access", passing: 4, total: 6 },
    { id: "CC7", name: "Monitoring", passing: 3, total: 4 },
    { id: "CC8", name: "Change management", passing: 0, total: 0 },
  ],
  checks: [
    { id: "AWS-02", title: "Console users have MFA", status: "fail", failing: 1, total: 2 },
    ...Array.from({ length: 9 }, (_, i) => ({ id: `GH-0${i}`, title: `Check ${i}`, status: "pass" as const, failing: 0, total: 1 })),
  ],
  trend: [
    { day: "2026-12-15", passing: 0, total: 0 },
    { day: "2026-12-16", passing: 5, total: 10 },
    { day: "2026-12-17", passing: 7, total: 10 },
  ],
  pinned: next,
};
const quiet = { findings: 2, policies: 0, answers: 0 };

const view = (r: Partial<Readiness>, canConnect = true, over: Partial<Parameters<typeof OverviewView>[0]> = {}) =>
  render(<OverviewView orgSlug="acme" readiness={{ ...base, ...r }} next={next} findings={[finding(1), finding(2)]} waiting={quiet} now={now} canConnect={canConnect} canFix {...over} />);

describe("OverviewView", () => {
  it("leads with the state in a sentence, then the one thing to do next with its proof", () => {
    view({});
    expect(screen.getByRole("heading", { level: 1, name: "3 of 10 checks need work" })).toBeTruthy();
    expect(screen.getByText("Last checked 12 minutes ago.")).toBeTruthy();
    const pinned = within(screen.getByTestId("pinned-finding"));
    expect(pinned.getByText("Anyone with the password owns the account.")).toBeTruthy();
    expect(pinned.getByText("The root user has no MFA device.")).toBeTruthy();
    expect(pinned.getByText("keys.active")).toBeTruthy(); // grouped settings get a line each
    expect(pinned.getByRole("link", { name: "Open finding" }).getAttribute("href")).toBe(`/acme/findings?f=${next.id}`);
  });

  it("shows a waiting fix, and sends whoever can approve it straight there", () => {
    const fix: FindingDetail["fix"] = {
      id: "f1", status: "proposed", reason: null, risk: "low", repository: "acme/infra", baseBranch: "main", prTitle: null, prBody: null, prUrl: null,
      checks: [{ name: "fmt", status: "pass", detail: "" }],
      files: [{ path: "infra/s3.tf", created: false, added: 1, removed: 0, rows: [{ kind: "row", left: null, right: { no: 1, text: "block = true", kind: "add" } }] }],
    };
    const { unmount } = view({}, true, { next: { ...next, status: "fix_proposed", fix } });
    expect(screen.getByRole("link", { name: "Review the fix" }).getAttribute("href")).toBe(`/acme/findings?f=${next.id}&view=fix`);
    expect(screen.getByRole("region", { name: "Preview of infra/s3.tf" }).textContent).toContain("block = true");
    unmount();
    view({}, true, { next: { ...next, status: "fix_proposed", fix }, canFix: false });
    expect(screen.queryByRole("link", { name: "Review the fix" })).toBeNull();
  });

  it("names every check that needs work, with the figure, the families and the days of evidence", () => {
    view({});
    expect(screen.getByRole("meter", { name: "Security controls passing" }).getAttribute("aria-valuenow")).toBe("7");
    expect(screen.getByRole("meter", { name: "Days of continuous evidence" }).getAttribute("aria-valuemax")).toBe("90");
    const checks = within(screen.getByRole("list", { name: "Every check" }));
    expect(checks.getAllByRole("listitem")).toHaveLength(8);
    expect(checks.getByRole("link", { name: "Console users have MFA" }).getAttribute("href")).toBe(`/acme/findings?f=${finding(2).id}`);
    expect(checks.getByText("1 of 2")).toBeTruthy(); // fails in one of two accounts
    expect(screen.getByText("and 2 more passing")).toBeTruthy();
    expect(screen.getByText("4 of 6")).toBeTruthy();
    expect(screen.getByText("No checks yet")).toBeTruthy();
  });

  it("queues everything else that needs a person, without repeating the next step", () => {
    view({}, true, { waiting: { findings: 2, policies: 1, answers: 3 } });
    const queue = within(screen.getByRole("region", { name: "Also waiting on you" }));
    expect(queue.queryByText("Finding 1")).toBeNull();
    expect(queue.getByRole("link", { name: /Finding 2/ })).toBeTruthy();
    expect(queue.getByRole("link", { name: /1 policy draft to review/ }).getAttribute("href")).toBe("/acme/policies");
    expect(queue.getByRole("link", { name: /3 questionnaire answers to review/ }).getAttribute("href")).toBe("/acme/questionnaires");
    expect(queue.getByRole("link", { name: "See all 2 findings" })).toBeTruthy();
  });

  it("says when nothing needs attention", () => {
    view({ pinned: null, urgentOpen: 0, openFindings: 0, controls: { passing: 10, total: 10 } }, true, { next: null, findings: [], waiting: { findings: 0, policies: 0, answers: 0 } });
    expect(screen.getByRole("heading", { level: 1, name: "All 10 checks pass" })).toBeTruthy();
    expect(screen.getByText("Nothing needs attention right now.")).toBeTruthy();
    expect(screen.getByText(/^Nothing else\./)).toBeTruthy();
  });

  it("puts the state in words for any count", () => {
    expect(headline({ passing: 0, total: 0 })).toBe("No checks have a result yet");
    expect(headline({ passing: 7, total: 8 })).toBe("1 of 8 checks needs work");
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

describe("TrendChart", () => {
  it("leaves out days before the first run and plots the share passing", () => {
    expect(trendPoints(base.trend).map(({ x, y }) => [x, Math.round(y)])).toEqual([[50, 50], [100, 30]]);
  });

  it("reads out the day under the pointer, and carries the numbers in a table", () => {
    const { container } = render(<TrendChart trend={base.trend} />);
    expect(screen.getByRole("table", { name: "Checks passing, last 3 days" }).textContent).toContain("5 of 10");
    const plot = container.querySelector("figure > div")!;
    plot.getBoundingClientRect = () => ({ left: 0, width: 100 }) as DOMRect;
    fireEvent.pointerMove(plot, { clientX: 45 });
    expect(plot.textContent).toContain("5 of 10");
    fireEvent.pointerLeave(plot);
    expect(plot.textContent).toBe("100%50%0%");
  });

  it("draws nothing before the first run", () => {
    expect(render(<TrendChart trend={[{ day: "2026-12-17", passing: 0, total: 0 }]} />).container.innerHTML).toBe("");
  });
});
