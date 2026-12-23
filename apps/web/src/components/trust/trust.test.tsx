import type { PublicTrust, TrustSettings } from "@assay/trust";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => vi.fn());
const refresh = vi.hoisted(() => vi.fn());
vi.mock("../../lib/client/api", () => ({ api, ApiError: class ApiError extends Error {} }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
const { ApiError } = (await import("../../lib/client/api")) as unknown as { ApiError: new (m: string) => Error };
const { ReportRequests } = await import("./report-requests");
const { TrustPage } = await import("./trust-page");
const { TrustSettingsForm } = await import("./trust-settings");

const bare: PublicTrust = { name: "Acme", slug: "acme", headline: "Security at Acme", intro: "", controls: null, verified: null, policies: null, acceptRequests: false };
const saved: TrustSettings = { published: false, headline: "", intro: "", showControls: false, showLastVerified: false, showPolicies: false, acceptRequests: false };
beforeEach(() => {
  api.mockReset().mockImplementation(async (_url: string, init: { body: unknown }) => init.body);
  refresh.mockReset();
});

describe("TrustPage", () => {
  it("is just the headline when nothing is switched on", () => {
    render(<TrustPage trust={bare} />);
    expect(screen.getAllByRole("heading").map((h) => h.textContent)).toEqual(["Security at Acme"]);
    expect(screen.queryByRole("form")).toBeNull();
  });

  it("shows passing checks, the count, the time checked, policies and the record's fingerprint", () => {
    render(<TrustPage trust={{ ...bare, controls: { passing: [{ id: "AWS-08", title: "Backups on" }], total: 3 }, verified: { lastCheckedAt: "2026-12-21T09:00:00Z", chainHead: { date: "2026-12-20", seq: "9", hash: "abc123" } }, policies: ["Encryption Policy"] }} />);
    expect(screen.getByText("1 of 3 checks passing")).toBeTruthy();
    expect(screen.getByText("Backups on")).toBeTruthy();
    expect(screen.getByText(/^Last checked 21 Dec, 09:00 UTC/)).toBeTruthy();
    expect(screen.getByText("Encryption Policy")).toBeTruthy();
    expect(screen.getByText("abc123")).toBeTruthy();
  });

  it("is honest when nothing passes or nothing has run", () => {
    const { rerender } = render(<TrustPage trust={{ ...bare, controls: { passing: [], total: 2 }, policies: [] }} />);
    expect(screen.getByText("No checks are passing right now.")).toBeTruthy();
    expect(screen.getByText("No policies are published yet.")).toBeTruthy();
    rerender(<TrustPage trust={{ ...bare, controls: { passing: [], total: 0 } }} />);
    expect(screen.getByText("The first checks haven't run yet.")).toBeTruthy();
  });

  it("sends a request, showing a refusal and then thanks", async () => {
    api.mockRejectedValueOnce(new ApiError("Too many requests right now."));
    render(<TrustPage trust={{ ...bare, acceptRequests: true }} />);
    for (const [label, value] of [["Your name", "Dana"], ["Company", "Globex"], ["Work email", "dana@globex.example"]] as const) fireEvent.change(screen.getByLabelText(label), { target: { value } });
    fireEvent.click(screen.getByRole("button", { name: "Request the report" }));
    expect(await screen.findByText("Too many requests right now.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Request the report" }));
    expect(await screen.findByText(/Thanks\. Acme has your request/)).toBeTruthy();
    expect(api).toHaveBeenLastCalledWith("/api/v1/trust/acme/requests", { method: "POST", body: { name: "Dana", company: "Globex", email: "dana@globex.example", message: "", website: "" } });
  });
});

describe("trust settings", () => {
  it("saves the switches without publishing, then publishes with them", async () => {
    render(<TrustSettingsForm orgSlug="acme" orgName="Acme" saved={saved} />);
    fireEvent.click(screen.getByRole("checkbox", { name: /Passing controls/ }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Saved. Nothing is public until you publish.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Publish" }));
    expect(await screen.findByText("The page is public.")).toBeTruthy();
    expect(api.mock.calls.map(([, init]) => (init as { body: TrustSettings }).body)).toEqual([{ ...saved, showControls: true }, { ...saved, showControls: true, published: true }]);
  });

  it("links to a public page and shows a refusal", async () => {
    api.mockRejectedValueOnce(new ApiError("Not you."));
    render(<TrustSettingsForm orgSlug="acme" orgName="Acme" saved={{ ...saved, published: true }} />);
    expect(screen.getByRole("link", { name: "/trust/acme" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Unpublish" }));
    expect(await screen.findByText("Not you.")).toBeTruthy();
  });

  it("lists requests, or says there are none", () => {
    const { rerender } = render(<ReportRequests requests={[]} />);
    expect(screen.getByText(/No requests yet/)).toBeTruthy();
    rerender(<ReportRequests requests={[{ id: "1", name: "Dana", email: "d@g.example", company: "Globex", message: "<b>hi</b>", createdAt: "2026-12-20T00:00:00Z" }]} />);
    expect(screen.getByText("<b>hi</b>")).toBeTruthy();
  });
});
