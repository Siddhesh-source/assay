import type { FindingDetail, FindingRow, FixDetail } from "@assay/views";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FindingsParams } from "../../lib/findings-params";

const router = { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));
const { FindingsView } = await import("./findings-view");

const id = (n: number) => `0190f4c0-0000-7000-8000-00000000000${n}`;
const row = (n: number, over: Partial<FindingRow> = {}): FindingRow => ({
  id: id(n),
  testId: "AWS-05",
  title: "S3 buckets block public access",
  headline: `Bucket ${n} is public`,
  resourceRef: `arn:aws:s3:::bucket-${n}`,
  severity: "high",
  status: "open",
  firstSeenAt: "2026-12-10T00:00:00Z",
  explained: true,
  why: `Anyone can read bucket ${n}.`,
  effort: "minutes",
  fixable: true,
  ...over,
});
const rows = [row(1, { severity: "critical" }), row(2), row(3, { fixable: false, testId: "AWS-01" })];
const detail = (n: number, over: Partial<FindingDetail> = {}): FindingDetail => ({
  ...rows[n - 1]!,
  criteria: ["CC6.1"],
  fix: null,
  explanation: { headline: `Bucket ${n} is public`, why_it_matters: "Anyone can read it.", what_we_saw: "blockPublicAcls is false", auditor_angle: "Shows access is restricted.", effort: "minutes" },
  explainedAt: "2026-12-10T00:01:00Z",
  observed: { status: "ok", values: { blockPublicAcls: false, bucket: "bucket-1" } },
  evidence: [{ id: "e1", seq: "42", hash: "ab".repeat(32), recordedAt: "2026-12-17T10:00:00Z", run: "latest" }],
  history: [{ id: "r1", status: "fail", finishedAt: "2026-12-17T10:00:00Z" }],
  ...over,
});

const fixOf = (over: Partial<FixDetail> = {}): FixDetail => ({
  id: "0190f4c0-0000-7000-8000-0000000000f1",
  status: "proposed",
  reason: null,
  risk: "low",
  repository: "acme/infra",
  baseBranch: "main",
  prTitle: "fix(security): block public access to bucket-1",
  prBody: "## What\nBlocks public access.",
  prUrl: null,
  checks: [{ name: "guardrails", status: "pass", detail: "6 changed lines." }, { name: "validate", status: "skipped", detail: "No provider mirror." }],
  files: [{ path: "infra/s3.tf", created: false, added: 1, removed: 1, rows: [{ kind: "row", left: { no: 2, text: "acl = public-read", kind: "del" }, right: { no: 2, text: "acl = private", kind: "add" } }] }],
  ...over,
});

const base: FindingsParams = { status: "active", severity: [], f: null };
function view(props: Partial<Parameters<typeof FindingsView>[0]> = {}) {
  return render(<FindingsView orgSlug="acme" findings={rows} more={false} params={base} detail={null} canFix {...props} />);
}
const press = (key: string) => act(() => void fireEvent.keyDown(document.body, { key }));
const selectedRow = () => document.querySelector("[data-state='selected']")?.getAttribute("data-finding-index");

beforeEach(() => {
  for (const fn of Object.values(router)) fn.mockReset();
});
afterEach(() => vi.unstubAllGlobals());

describe("FindingsView keyboard triage", () => {
  it("moves with j and k within the list and opens the selection with Enter", () => {
    view();
    expect(selectedRow()).toBe("0");
    press("k");
    expect(selectedRow()).toBe("0");
    press("j");
    press("j");
    press("j");
    expect(selectedRow()).toBe("2");
    press("k");
    press("Enter");
    expect(router.push).toHaveBeenCalledWith(`/acme/findings?f=${id(2)}`, { scroll: false });
  });

  it("ignores shortcuts while typing in a filter", () => {
    view();
    fireEvent.keyDown(screen.getByLabelText("Status"), { key: "j" });
    expect(selectedRow()).toBe("0");
  });

  it("requests a fix for the selected finding with f, and announces it", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ id: "x", status: "requested", created: true }));
    vi.stubGlobal("fetch", fetchMock);
    view();
    press("j");
    await act(async () => void fireEvent.keyDown(document.body, { key: "f" }));
    expect(fetchMock).toHaveBeenCalledWith(`/api/v1/orgs/acme/findings/${id(2)}/remediations`, expect.objectContaining({ method: "POST" }));
    expect(screen.getByRole("status").textContent).toBe("Fix requested for “Bucket 2 is public”.");
    expect(router.refresh).toHaveBeenCalled();
  });

  it("does nothing with f on a finding Assay can't fix, or for a role that can't ask", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const { unmount } = view();
    press("j");
    press("j");
    await act(async () => void fireEvent.keyDown(document.body, { key: "f" }));
    unmount();
    view({ canFix: false });
    await act(async () => void fireEvent.keyDown(document.body, { key: "f" }));
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("FindingsView URL state", () => {
  it("keeps filters in the URL and clears the open finding when they change", () => {
    view({ params: { ...base, f: id(1) }, detail: detail(1) });
    fireEvent.change(screen.getByLabelText("Status"), { target: { value: "resolved" } });
    expect(router.replace).toHaveBeenCalledWith("/acme/findings?status=resolved", { scroll: false });
    fireEvent.change(screen.getByLabelText("Severity"), { target: { value: "critical,high" } });
    expect(router.replace).toHaveBeenLastCalledWith("/acme/findings?severity=critical%2Chigh", { scroll: false });
  });

  it("links each headline to its drawer and selects the open finding's row", () => {
    view({ params: { ...base, f: id(3) }, detail: detail(3) });
    expect(selectedRow()).toBe("2");
    expect(screen.getByRole("link", { name: "Bucket 1 is public", hidden: true }).getAttribute("href")).toBe(`/acme/findings?f=${id(1)}`);
  });
});

describe("FindingsView states", () => {
  it("shows the populated table with severity, resource, first seen and status", () => {
    view({ findings: [row(1, { severity: "critical", status: "fix_proposed" })], more: true });
    const r = screen.getByTestId(`finding-${id(1)}`);
    // Severity and status appear twice: as columns, and under the headline on a phone.
    expect(within(r).getAllByRole("img", { name: "Critical severity" })).toHaveLength(2);
    expect(within(r).getByTitle("arn:aws:s3:::bucket-1")).toBeTruthy();
    expect(within(r).getByText("10 Dec 2026")).toBeTruthy();
    expect(within(r).getAllByText("Fix proposed")).toHaveLength(2);
    expect(within(r).queryByText(/Explaining/)).toBeNull();
    expect(screen.getByText("Showing the 1 most severe. Narrow the filters to see the rest.")).toBeTruthy();
  });

  it("previews the selected finding beside the list, and follows j", () => {
    view();
    const preview = screen.getByRole("complementary", { name: "Selected finding" });
    expect(within(preview).getByText("Anyone can read bucket 1.")).toBeTruthy();
    expect(within(preview).getByText("A few minutes")).toBeTruthy();
    press("j");
    expect(within(preview).getByRole("heading", { name: "Bucket 2 is public" })).toBeTruthy();
    fireEvent.click(within(preview).getByRole("button", { name: "Open finding" }));
    expect(router.push).toHaveBeenCalledWith(`/acme/findings?f=${id(2)}`, { scroll: false });
  });

  it("offers the fix itself when one is waiting, to roles that can approve it", () => {
    const findings = [row(1, { status: "fix_proposed" })];
    const { unmount } = view({ findings });
    fireEvent.click(screen.getByRole("button", { name: "Review the fix" }));
    expect(router.push).toHaveBeenCalledWith(`/acme/findings?f=${id(1)}&view=fix`, { scroll: false });
    unmount();
    view({ findings, canFix: false });
    expect(screen.queryByRole("button", { name: "Review the fix" })).toBeNull();
  });

  it("marks findings still waiting for an explanation", () => {
    view({ findings: [row(1, { explained: false, why: null, effort: null, headline: "S3 buckets block public access" })] });
    expect(within(screen.getByTestId(`finding-${id(1)}`)).getByText("Explaining… s3 bucket-1")).toBeTruthy();
  });

  it("says nothing needs attention when the default view is empty", () => {
    view({ findings: [] });
    expect(screen.getByText("Nothing needs attention.")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Clear filters" })).toBeNull();
  });

  it("offers to clear filters when a filtered view is empty", () => {
    view({ findings: [], params: { ...base, severity: ["low"] } });
    expect(screen.getByText("No findings match these filters.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Clear filters" }).getAttribute("href")).toBe("/acme/findings");
  });
});

describe("finding drawer", () => {
  it("shows the explanation, observed values, evidence and history, and drafts a fix", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ id: "x", status: "requested", created: true }));
    vi.stubGlobal("fetch", fetchMock);
    view({ params: { ...base, f: id(1) }, detail: detail(1) });
    const drawer = screen.getByRole("dialog", { name: "Bucket 1 is public" });
    expect(within(drawer).getByText("Anyone can read it.")).toBeTruthy();
    expect(within(drawer).getByText("blockPublicAcls")).toBeTruthy();
    expect(within(drawer).getByText("false")).toBeTruthy();
    expect(within(drawer).getByText(/#42, 17 Dec/)).toBeTruthy();
    expect(within(drawer).getByText("Failed")).toBeTruthy();
    expect(within(drawer).getByText("A few minutes")).toBeTruthy();
    await act(async () => void fireEvent.click(within(drawer).getByRole("button", { name: /Draft fix/ })));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("closes into the list URL", () => {
    view({ params: { ...base, status: "all", f: id(1) }, detail: detail(1) });
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(router.replace).toHaveBeenCalledWith("/acme/findings?status=all", { scroll: false });
  });

  it("shows a skeleton until the finding loads, then explaining, unavailable evidence and fix states", () => {
    const { rerender } = view({ params: { ...base, f: id(1) }, detail: null });
    expect(screen.getByRole("dialog", { name: "Loading finding…" })).toBeTruthy();
    const props = { orgSlug: "acme", findings: rows, more: false, params: { ...base, f: id(1) }, canFix: true };
    rerender(<FindingsView {...props} detail={detail(1, { explanation: null, observed: { status: "unavailable", reason: "The evidence object is missing from the store." }, fix: fixOf({ status: "requested", files: [], checks: [], prTitle: null }) })} />);
    expect(screen.getByText(/^Explaining…/)).toBeTruthy();
    expect(screen.getByText("The evidence object is missing from the store.")).toBeTruthy();
    expect(screen.getByText("Fix requested. Assay is drafting it.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Draft fix/ })).toBeNull();
    rerender(<FindingsView {...props} detail={detail(1, { fixable: false })} />);
    expect(screen.getByText("This one needs a change outside your code.")).toBeTruthy();
    rerender(<FindingsView {...props} canFix={false} detail={detail(1)} />);
    expect(screen.getByText("Ask an engineer or admin to draft a fix.")).toBeTruthy();
  });

  it("reviews a proposed fix in its tab and approves it", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ id: fixOf().id, status: "approved", prUrl: null }));
    vi.stubGlobal("fetch", fetchMock);
    view({ params: { ...base, f: id(1) }, detail: detail(1, { status: "fix_proposed", fix: fixOf() }) });
    const drawer = screen.getByRole("dialog", { name: "Bucket 1 is public" });
    await act(async () => void fireEvent.mouseDown(within(drawer).getByRole("tab", { name: "Proposed fix" }), { button: 0 }));
    const panel = within(drawer).getByRole("tabpanel");
    expect(within(panel).getByRole("table", { name: "Changes to infra/s3.tf" })).toBeTruthy();
    expect(within(panel).getByText("Low risk")).toBeTruthy();
    expect(within(panel).getByText("fix(security): block public access to bucket-1")).toBeTruthy();
    expect(within(panel).getByText("Skipped")).toBeTruthy();
    await act(async () => void fireEvent.click(within(drawer).getByRole("button", { name: "Approve and open PR" })));
    expect(fetchMock.mock.calls[0]?.[0]).toBe(`/api/v1/orgs/acme/remediations/${fixOf().id}/approve`);
    expect(router.refresh).toHaveBeenCalled();
    expect(screen.getByText("Fix approved. Assay is opening the pull request.")).toBeTruthy();
  });

  it("opens on the fix when the link says so", () => {
    view({ params: { ...base, f: id(1), fix: true }, detail: detail(1, { status: "fix_proposed", fix: fixOf() }) });
    expect(screen.getByRole("tab", { name: "Proposed fix" }).getAttribute("aria-selected")).toBe("true");
  });

  it("explains a fix that needs a person, and shows other fix states without actions", async () => {
    const props = { orgSlug: "acme", findings: rows, more: false, params: { ...base, f: id(1) }, canFix: true };
    const reason = "No Terraform in your connected GitHub accounts defines \"bucket-1\" (aws_s3_bucket).";
    const { rerender } = render(<FindingsView {...props} detail={detail(1, { fix: fixOf({ status: "needs_human", reason, files: [], checks: [], prTitle: null }) })} />);
    await act(async () => void fireEvent.mouseDown(screen.getByRole("tab", { name: "Proposed fix" }), { button: 0 }));
    expect(screen.getByText(reason)).toBeTruthy();
    expect(screen.getByRole("button", { name: /Draft again/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Discard" })).toBeTruthy();
    rerender(<FindingsView {...props} detail={detail(1, { fix: fixOf({ status: "approved", prUrl: "https://github.com/acme/infra/pull/9" }) })} />);
    expect(screen.getByText("Pull request opened.")).toBeTruthy();
    rerender(<FindingsView {...props} canFix={false} detail={detail(1, { fix: fixOf() })} />);
    expect(screen.getByText("A drafted fix is waiting for an engineer or admin to review.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Approve/ })).toBeNull();
  });

  it("shows why a fix request failed", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ error: { code: "finding_closed", message: "This finding is already resolved.", requestId: "r" } }, { status: 409 })));
    view({ params: { ...base, f: id(1) }, detail: detail(1) });
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: /Draft fix/ })));
    expect(screen.getAllByText("This finding is already resolved.").length).toBeGreaterThan(0);
  });
});
