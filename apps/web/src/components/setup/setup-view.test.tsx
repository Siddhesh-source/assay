import type { ConnectorScan } from "@assay/views";
import { render, screen, within } from "@testing-library/react";
import type { ComponentProps } from "react";
import { describe, expect, it, vi } from "vitest";
import type { IntegrationRow } from "../integrations/types";
import { SetupView } from "./setup-view";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const scanOf = (kind: ConnectorScan["kind"], ...statuses: ConnectorScan["lines"][number]["status"][]): ConnectorScan => ({
  kind,
  ran: statuses.filter((s) => s !== "not_run").length,
  passing: statuses.filter((s) => s === "pass").length,
  failing: statuses.filter((s) => s === "fail").length,
  lines: statuses.map((status, i) => ({ id: `${kind}-${i}`, status, text: `${kind} check ${i}` })),
});
const waiting = [scanOf("aws", "not_run", "not_run"), scanOf("github", "not_run"), scanOf("google", "not_run")];
const aws = (status: IntegrationRow["status"], lastError: IntegrationRow["lastError"] = null): IntegrationRow => ({ id: "i1", kind: "aws", accountId: "123456789012", status, externalId: "e".repeat(64), verifiedAt: null, lastError, stackLink: null });
const none = { configured: true, accounts: [], notice: null };
const view = (props: Partial<ComponentProps<typeof SetupView>> = {}) => render(<SetupView orgSlug="acme" aws={[]} github={none} google={none} scan={waiting} {...props} />);
const step = (n: number) => within(screen.getByTestId(`setup-${n}`));

describe("SetupView", () => {
  it("offers all three systems to a new org, with no scan and nothing claimed", () => {
    view();
    for (const n of [1, 2, 3]) expect(step(n).getByText("Not connected")).toBeTruthy();
    expect(step(1).getByLabelText("Account ID")).toBeTruthy();
    expect(step(2).getByRole("link").getAttribute("href")).toBe("/api/v1/orgs/acme/integrations/github/install?from=setup");
    expect(step(3).getByRole("link").getAttribute("href")).toBe("/api/v1/orgs/acme/integrations/google/start?from=setup");
    expect(screen.queryByRole("heading", { name: "Your first scan" })).toBeNull();
    expect(screen.getByRole("link", { name: "Skip for now" })).toBeTruthy();
  });

  it("shows a system as scanning until its results arrive, and lists only connected ones", () => {
    const { rerender } = view({ aws: [aws("active")] });
    expect(step(1).getByText("Connected, scanning")).toBeTruthy();
    expect(screen.getByTestId("scan-aws")).toBeTruthy();
    expect(screen.queryByTestId("scan-github")).toBeNull();
    expect(screen.getByText(/Reading your settings/)).toBeTruthy();
    rerender(<SetupView orgSlug="acme" aws={[aws("active")]} github={none} google={none} scan={[scanOf("aws", "pass", "fail"), ...waiting.slice(1)]} />);
    expect(step(1).getByText("Connected")).toBeTruthy();
    expect(screen.getByText("Every check has a result.")).toBeTruthy();
    expect(within(screen.getByTestId("scan-aws")).getByText("Needs work")).toBeTruthy();
    expect(screen.getByRole("link", { name: "See your readiness" })).toBeTruthy();
  });

  it("says why a connection doesn't work and lets the person carry on from there", () => {
    view({ aws: [aws("pending", { code: "access_denied", reason: "AWS refused access.", at: "2026-12-24T09:00:00Z" } as IntegrationRow["lastError"])], github: { configured: true, accounts: [{ name: "acme", status: "revoked" }], notice: { kind: "error", code: "forbidden" } } });
    expect(step(1).getByText("AWS refused access.")).toBeTruthy();
    expect(step(1).getByRole("button", { name: "Verify connection" })).toBeTruthy();
    expect(step(2).getByText("Needs attention")).toBeTruthy();
    expect(step(2).getByRole("alert")).toBeTruthy();
    expect(step(2).getByRole("link", { name: "Install the GitHub App" })).toBeTruthy();
  });

  it("doesn't offer what this server can't do", () => {
    view({ google: { configured: false, accounts: [], notice: null } });
    expect(step(3).getByText("Not set up here")).toBeTruthy();
    expect(step(3).queryByRole("link")).toBeNull();
  });
});
