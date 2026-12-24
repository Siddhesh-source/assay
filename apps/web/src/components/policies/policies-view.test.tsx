import type { CompanyProfile, PolicyRow } from "@assay/views";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const router = { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));
const { PoliciesView } = await import("./policies-view");
const { ProfileForm } = await import("./profile-form");

const row = (key: string, over: Partial<PolicyRow> = {}): PolicyRow => ({ key, title: `${key} policy`, purpose: "Why", criteria: ["CC6.1"], status: "not_drafted", latestVersion: null, approvedVersion: null, updatedAt: null, ...over });
const approved = (key: string) => row(key, { status: "approved", latestVersion: 1, approvedVersion: 1 });
const ok = () => new Response(JSON.stringify({ id: "d", version: 1, status: "drafting", created: true }), { status: 200, headers: { "content-type": "application/json" } });
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  router.refresh.mockReset();
  fetchMock = vi.fn(async () => ok());
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());
const bodies = () => fetchMock.mock.calls.map((c) => JSON.parse(String((c[1] as RequestInit).body)) as unknown);

describe("PoliciesView", () => {
  it("counts acceptances and what is waiting for you", () => {
    const acceptance = { a: { version: 1, accepted: 2, people: 3, mineAt: null }, b: { version: 1, accepted: 3, people: 3, mineAt: "2026-12-20T00:00:00Z" } };
    render(<PoliciesView orgSlug="acme" policies={[approved("a"), approved("b")]} acceptance={acceptance} canDraft={false} />);
    expect(screen.getByTestId("policies-summary").textContent).toContain("1 waiting for you to accept");
    expect(screen.getByTestId("policy-a").textContent).toContain("Version 1, accepted by 2 of 3");
  });

  it("drafts the whole set from the empty state, one request per policy", async () => {
    render(<PoliciesView orgSlug="acme" policies={[row("a"), row("b")]} canDraft />);
    expect(screen.getByText("No policies drafted yet.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Draft the whole set" }));
    await vi.waitFor(() => expect(router.refresh).toHaveBeenCalled());
    expect(bodies()).toEqual([{ kind: "policy", policyKey: "a" }, { kind: "policy", policyKey: "b" }]);
  });

  it("shows status, versions and a draft button only where it helps", () => {
    render(
      <PoliciesView
        orgSlug="acme"
        canDraft
        policies={[row("a", { status: "approved", latestVersion: 2, approvedVersion: 2 }), row("b", { status: "draft", latestVersion: 3, approvedVersion: 2 }), row("c", { status: "failed", latestVersion: 1 })]}
      />,
    );
    const b = within(screen.getByTestId("policy-b"));
    expect(b.getAllByText("Needs review")).toBeTruthy();
    expect(b.getByText("Version 3, version 2 approved")).toBeTruthy();
    expect(b.getByRole("link", { name: "b policy" }).getAttribute("href")).toBe("/acme/policies/b");
    expect(within(screen.getByTestId("policy-a")).queryByRole("button")).toBeNull();
    expect(within(screen.getByTestId("policy-c")).getByRole("button", { name: "Draft c policy" })).toBeTruthy();
    expect(screen.getByTestId("policies-summary").textContent).toBe("2 of 3 approved");
    expect(screen.queryByText("No policies drafted yet.")).toBeNull();
  });

  it("shows why a draft couldn't start", async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ error: { code: "forbidden", message: "Your role can't draft policies.", requestId: "r" } }), { status: 403 }));
    render(<PoliciesView orgSlug="acme" policies={[row("a", { status: "failed" })]} canDraft />);
    fireEvent.click(screen.getByRole("button", { name: "Draft a policy" }));
    expect((await screen.findByText("Your role can't draft policies.")).textContent).toBeTruthy();
  });

  it("is read-only for engineers", () => {
    render(<PoliciesView orgSlug="acme" policies={[row("a")]} canDraft={false} />);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByText("An owner or admin drafts and approves policies.")).toBeTruthy();
  });
});

describe("ProfileForm", () => {
  const empty: CompanyProfile = { headcount: null, stack: [], suggestedStack: ["AWS", "GitHub"], updatedAt: null };

  it("suggests the stack from integrations and saves what the owner enters", async () => {
    render(<ProfileForm orgSlug="acme" profile={empty} canEdit />);
    expect((screen.getByLabelText("Stack") as HTMLInputElement).value).toBe("AWS, GitHub");
    expect(screen.getByRole("status").textContent).toContain("suggested from your connected integrations");
    fireEvent.change(screen.getByLabelText("People"), { target: { value: "18" } });
    fireEvent.change(screen.getByLabelText("Stack"), { target: { value: "AWS, GitHub, , Linear " } });
    fireEvent.click(screen.getByRole("button", { name: "Save profile" }));
    await vi.waitFor(() => expect(screen.getByRole("status").textContent).toBe("Profile saved. New drafts will cite it."));
    expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/v1/orgs/acme/profile");
    expect(bodies()).toEqual([{ headcount: 18, stack: ["AWS", "GitHub", "Linear"] }]);
  });

  it("shows the profile read-only to others", () => {
    render(<ProfileForm orgSlug="acme" profile={{ ...empty, headcount: 9, stack: ["AWS"] }} canEdit={false} />);
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.getByText("9")).toBeTruthy();
  });
});
