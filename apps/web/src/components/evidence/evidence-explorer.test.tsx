import type { EvidencePayload, EvidenceRecord } from "@assay/views";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EvidenceParams } from "../../lib/evidence-href";

const router = { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));
const { EvidenceExplorer } = await import("./evidence-explorer");

const none: EvidenceParams = { criterion: null, test: null, from: null, to: null, before: null, r: null };
const record = (seq: number, over: Partial<EvidenceRecord> = {}): EvidenceRecord => ({
  id: `0190f4c0-0000-7000-8000-0000000000${String(seq).padStart(2, "0")}`,
  seq: String(seq),
  recordedAt: "2026-12-17T10:00:00Z",
  testId: "AWS-05",
  testTitle: "S3 buckets block public access",
  criteria: ["CC6.1"],
  status: "pass",
  hash: `${String(seq).padStart(2, "0")}`.repeat(32),
  prevHash: `${String(seq - 1).padStart(2, "0")}`.repeat(32),
  ...over,
});

function explorer(over: Partial<Parameters<typeof EvidenceExplorer>[0]> = {}) {
  return render(
    <EvidenceExplorer
      orgSlug="acme"
      basePath="/acme/evidence"
      records={[record(3, { status: "fail" }), record(2), record(1)]}
      next={null}
      params={none}
      criteria={["CC6.1", "CC7.1"]}
      tests={[{ id: "AWS-05", title: "S3 buckets block public access" }]}
      {...over}
    />,
  );
}

beforeEach(() => {
  router.push.mockReset();
  router.replace.mockReset();
});
afterEach(() => vi.unstubAllGlobals());

describe("EvidenceExplorer", () => {
  it("lists records with seq, test, result and both hashes", () => {
    explorer();
    const row = within(screen.getByTestId("record-3"));
    expect(row.getByRole("link", { name: "Open record 3" }).getAttribute("href")).toBe(`/acme/evidence?r=${record(3).id}`);
    expect(row.getByText("AWS-05")).toBeTruthy();
    expect(row.getByText("Failed")).toBeTruthy();
    expect(row.getByRole("button", { name: /Record 3 hash/ })).toBeTruthy();
    expect(row.getByRole("button", { name: /Record 3 previous hash/ })).toBeTruthy();
  });

  it("puts filters in the url and starts again from the newest record", () => {
    explorer({ params: { ...none, before: "40" } });
    fireEvent.change(screen.getByLabelText("Control"), { target: { value: "CC7.1" } });
    expect(router.replace).toHaveBeenCalledWith("/acme/evidence?criterion=CC7.1", { scroll: false });
    fireEvent.change(screen.getByLabelText("From"), { target: { value: "2026-12-01" } });
    expect(router.replace).toHaveBeenLastCalledWith("/acme/evidence?from=2026-12-01", { scroll: false });
  });

  it("pages to older records and back to the newest", () => {
    explorer({ next: "1", params: { ...none, test: "AWS-05", before: "4" } });
    const pages = within(screen.getByRole("navigation", { name: "Evidence pages" }));
    expect(pages.getByRole("link", { name: "Older records" }).getAttribute("href")).toBe("/acme/evidence?test=AWS-05&before=1");
    expect(pages.getByRole("link", { name: "Newest records" }).getAttribute("href")).toBe("/acme/evidence?test=AWS-05");
  });

  it("explains an empty chain and an empty filter differently", () => {
    const { unmount } = explorer({ records: [] });
    expect(screen.getByText("No evidence yet.")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Show all records" })).toBeNull();
    unmount();
    explorer({ records: [], params: { ...none, test: "AWS-05" } });
    expect(screen.getByText("No records match these filters.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Show all records" }).getAttribute("href")).toBe("/acme/evidence");
  });

  it("opens a record's payload through the audited route", async () => {
    const ok: EvidencePayload = { record: record(2), payloadSha256: "cd".repeat(32), payload: { status: "ok", json: { test: "AWS-05", results: [] } } };
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(ok), { status: 200, headers: { "content-type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);
    explorer({ params: { ...none, r: record(2).id } });
    expect((await screen.findByLabelText("Payload of record 2")).textContent).toContain('"test": "AWS-05"');
    expect(fetchMock).toHaveBeenCalledWith(`/api/v1/orgs/acme/evidence/${record(2).id}/payload`, expect.anything());
  });
});

describe("PayloadDrawer", () => {
  it("says plainly when a payload doesn't match its hash", async () => {
    const bad: EvidencePayload = { record: record(2), payloadSha256: "cd".repeat(32), payload: { status: "unavailable", reason: "The stored payload doesn't match its recorded hash. Run Verify on the ledger." } };
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(bad), { status: 200, headers: { "content-type": "application/json" } })));
    explorer({ params: { ...none, r: record(2).id } });
    expect((await screen.findByText(/doesn't match its recorded hash/)).textContent).toContain("Run Verify");
    expect(screen.queryByLabelText("Payload of record 2")).toBeNull();
  });
});
