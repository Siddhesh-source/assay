import type { PolicyDetail, PolicyDocument } from "@assay/views";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const router = { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));
const { PolicyEditor } = await import("./policy-editor");

const template = { key: "business-continuity", title: "Backup and Disaster Recovery Policy", purpose: "", criteria: ["A1.2"], outline: ["Purpose and scope", "Backups"], tests: ["AWS-08"] };
const head = (version: number, status: PolicyDocument["status"]) => ({ id: `d${version}`, version, status, author: "agent" as const, createdAt: "2026-12-17T10:00:00Z", createdBy: null, approvedAt: null, approvedBy: null });
const doc = (version: number, status: PolicyDocument["status"], over: Partial<PolicyDocument> = {}): PolicyDocument => ({
  ...head(version, status),
  sections: [
    { heading: "Purpose and scope", body_md: "This covers production data [E1]." },
    { heading: "Backups", body_md: "We back up daily [E2]. Restores are tested [OWNER TO CONFIRM: how often?]." },
  ],
  citations: [
    { id: "E1", summary: "Company profile: 18 people.", source: { kind: "profile" } },
    { id: "E2", summary: "AWS-08 passed on 2 of 2 resources.", source: { kind: "test", testId: "AWS-08", status: "pass", evidenceId: "0190f4c0-0000-7000-8000-000000000001", seq: "4" } },
  ],
  openQuestions: ["how often?"],
  error: null,
  ...over,
});
const detail = (current: PolicyDocument | null, versions = current ? [head(current.version, current.status)] : []): PolicyDetail => ({ template, versions, current, approvedVersion: null });
const ok = (body: unknown = {}) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  router.push.mockReset();
  router.refresh.mockReset();
  fetchMock = vi.fn(async () => ok());
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());
const lastBody = () => JSON.parse(String((fetchMock.mock.calls.at(-1)?.[1] as RequestInit).body)) as unknown;

describe("PolicyEditor", () => {
  it("blocks approval while questions remain; answering one in the editor saves a new version", async () => {
    render(<PolicyEditor orgSlug="acme" detail={detail(doc(1, "draft"))} canEdit canApprove />);
    expect((screen.getByRole("button", { name: "Approve version 1" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText("Answer the open question first.")).toBeTruthy();
    expect(within(screen.getByTestId("open-questions")).getByText("how often?")).toBeTruthy();
    expect(screen.getByRole("link", { name: /^E2:/ }).getAttribute("href")).toBe("/acme/evidence?r=0190f4c0-0000-7000-8000-000000000001");

    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByLabelText("Backups (markdown)"), { target: { value: "We back up daily [E2]. Restores are tested every quarter." } });
    expect(within(screen.getByRole("region", { name: "Backups preview" })).getByText(/every quarter/)).toBeTruthy();
    expect(screen.queryByTestId("open-questions")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Save as version 2" }));
    await vi.waitFor(() => expect(router.push).toHaveBeenCalledWith("/acme/policies/business-continuity"));
    expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/v1/orgs/acme/policies/business-continuity/versions");
    expect(lastBody()).toMatchObject({ basedOn: 1, sections: [{ heading: "Purpose and scope" }, { heading: "Backups", body_md: "We back up daily [E2]. Restores are tested every quarter." }] });
  });

  it("approves a draft with nothing left to confirm", async () => {
    const clean = doc(2, "draft", { sections: [{ heading: "Backups", body_md: "We back up daily [E2]." }], openQuestions: [] });
    render(<PolicyEditor orgSlug="acme" detail={detail(clean)} canEdit canApprove />);
    fireEvent.click(screen.getByRole("button", { name: "Approve version 2" }));
    await vi.waitFor(() => expect(router.refresh).toHaveBeenCalled());
    expect(lastBody()).toEqual({ version: 2 });
  });

  it("shows a save conflict instead of losing the edit", async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ error: { code: "version_conflict", message: "Someone saved a newer version while you were editing.", requestId: "r" } }), { status: 409 }));
    render(<PolicyEditor orgSlug="acme" detail={detail(doc(1, "draft"))} canEdit canApprove />);
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.click(screen.getByRole("button", { name: "Save as version 2" }));
    expect(await screen.findByText(/Someone saved a newer version/)).toBeTruthy();
    expect(screen.getByLabelText("Backups (markdown)")).toBeTruthy();
  });

  it("shows drafting, failed and not-drafted states", () => {
    const { unmount } = render(<PolicyEditor orgSlug="acme" detail={detail(doc(1, "drafting", { sections: [], citations: [] }))} canEdit canApprove />);
    expect(screen.getByRole("status").textContent).toContain("The agent is drafting this policy");
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
    unmount();

    const failed = render(<PolicyEditor orgSlug="acme" detail={detail(doc(1, "failed", { sections: [], error: "No model is configured on this server." }))} canEdit canApprove />);
    expect(screen.getByText(/No model is configured/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Write by hand" }));
    expect(screen.getByLabelText("Purpose and scope (markdown)")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Save as version 2" }) as HTMLButtonElement).disabled).toBe(true);
    failed.unmount();

    render(<PolicyEditor orgSlug="acme" detail={detail(null)} canEdit canApprove />);
    expect(screen.getByText("Not drafted yet.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Draft with AI" }));
    expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/v1/orgs/acme/documents");
  });

  it("keeps older versions and other roles read-only", () => {
    const old = detail(doc(1, "approved", { approvedAt: "2026-12-17T10:00:00Z", approvedBy: "priya@acme.com" }), [head(2, "draft"), head(1, "approved")]);
    const { unmount } = render(<PolicyEditor orgSlug="acme" detail={old} canEdit canApprove />);
    expect(screen.getByText(/You're viewing version 1, which is read-only/)).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByText(/by priya@acme.com/)).toBeTruthy();
    unmount();
    render(<PolicyEditor orgSlug="acme" detail={detail(doc(1, "draft"))} canEdit={false} canApprove={false} />);
    expect(screen.queryByRole("button")).toBeNull();
  });
});
