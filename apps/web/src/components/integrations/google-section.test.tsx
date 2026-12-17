import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => vi.fn());
vi.mock("../../lib/client/api", () => ({ api, ApiError: class ApiError extends Error {} }));

const { GoogleSection } = await import("./google-section");

const base = { orgSlug: "acme", canConnect: true, configured: true, workspaces: [], notice: null };
const workspace = { id: "i1", customerId: "C0abc", status: "active" as const, departedCount: null };

beforeEach(() => api.mockReset());

describe("GoogleSection", () => {
  it("offers the consent link to owners and admins, and explains for others", () => {
    const { rerender } = render(<GoogleSection {...base} />);
    expect(screen.getByRole("link", { name: "Connect Google Workspace" }).getAttribute("href")).toBe("/api/v1/orgs/acme/integrations/google/start");
    rerender(<GoogleSection {...base} canConnect={false} />);
    expect(screen.getByText("No Google Workspace yet. An owner or admin can connect it.")).toBeTruthy();
    rerender(<GoogleSection {...base} configured={false} />);
    expect(screen.getByText(/isn't set up on this Assay server/)).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("shows a connected workspace and a reconnect-needed one", () => {
    render(<GoogleSection {...base} workspaces={[workspace, { ...workspace, id: "i2", customerId: "C0old", status: "error" }]} />);
    expect(screen.getByTestId("google-C0abc").textContent).toContain("Connected");
    expect(screen.getByTestId("google-C0old").textContent).toContain("Reconnect needed");
  });

  it("explains the consent redirect's result", () => {
    const { rerender } = render(<GoogleSection {...base} notice={{ kind: "connected" }} />);
    expect(screen.getByRole("status").textContent).toContain("Google Workspace is connected");
    rerender(<GoogleSection {...base} notice={{ kind: "error", code: "declined" }} />);
    expect(screen.getByRole("alert").textContent).toContain("consent was cancelled");
  });

  it("saves the departed list and shows only the count back", async () => {
    api.mockResolvedValueOnce({ count: 2 });
    render(<GoogleSection {...base} workspaces={[workspace]} />);
    expect(screen.getByText(/GW-02 is not applicable/)).toBeTruthy();
    fireEvent.change(screen.getByRole("textbox", { name: "Departed people's addresses" }), { target: { value: "ivy@acme.com\nzed@acme.com, " } });
    fireEvent.click(screen.getByRole("button", { name: "Save list" }));
    await waitFor(() => expect(screen.getByText("2 departed people are on the list. Saving replaces it.")).toBeTruthy());
    expect(api).toHaveBeenCalledWith("/api/v1/orgs/acme/integrations/i1/departed", { method: "PUT", body: { emails: ["ivy@acme.com", "zed@acme.com"] } });
    expect((screen.getByRole("textbox", { name: "Departed people's addresses" }) as HTMLTextAreaElement).value).toBe("");
  });

  it("shows a save error, and gives other roles the count without the editor", async () => {
    api.mockRejectedValueOnce(new Error("network"));
    const { rerender } = render(<GoogleSection {...base} workspaces={[workspace]} />);
    fireEvent.click(screen.getByRole("button", { name: "Save list" }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("Couldn't save the list"));
    rerender(<GoogleSection {...base} canConnect={false} workspaces={[{ ...workspace, departedCount: 1 }]} />);
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.getByText("1 departed person is on the list.")).toBeTruthy();
  });
});
