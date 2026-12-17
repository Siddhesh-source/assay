import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ExportButtons, exportRange } from "./export-buttons";

afterEach(() => vi.unstubAllGlobals());

describe("exportRange", () => {
  it("uses the explorer's dates, or the 30 days up to today", () => {
    const today = new Date("2026-12-17T15:00:00Z");
    expect(exportRange("2026-12-01", "2026-12-10", today)).toEqual({ from: "2026-12-01", to: "2026-12-10" });
    expect(exportRange(null, null, today)).toEqual({ from: "2026-11-18", to: "2026-12-17" });
    expect(exportRange(null, "2026-03-01", today)).toEqual({ from: "2026-01-31", to: "2026-03-01" });
  });
});

describe("ExportButtons", () => {
  it("downloads the file for the range", async () => {
    const fetchMock = vi.fn(async () => new Response("seq\r\n", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: vi.fn(() => "blob:x"), revokeObjectURL: vi.fn() }));
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    render(<ExportButtons orgSlug="acme" from="2026-12-01" to="2026-12-10" />);
    fireEvent.click(screen.getByRole("button", { name: "Export CSV" }));
    await vi.waitFor(() => expect(click).toHaveBeenCalled());
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/orgs/acme/evidence/export?format=csv&from=2026-12-01&to=2026-12-10");
  });

  it("shows a refusal instead of downloading it", async () => {
    const body = { error: { code: "invalid_input", message: "That range holds more than 10,000 records. Export a shorter range.", requestId: "r" } };
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(body), { status: 400 })));
    render(<ExportButtons orgSlug="acme" from={null} to={null} />);
    fireEvent.click(screen.getByRole("button", { name: "Export PDF" }));
    expect((await screen.findByText(/Export a shorter range/)).textContent).toContain("10,000");
  });
});
