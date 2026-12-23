import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => vi.fn());
const refresh = vi.hoisted(() => vi.fn());
vi.mock("../../lib/client/api", () => ({ api, ApiError: class ApiError extends Error {} }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
const { ApiError } = (await import("../../lib/client/api")) as unknown as { ApiError: new (m: string) => Error };
const { SlackSection } = await import("./slack-section");

const base = { orgSlug: "acme", canConnect: true, configured: true, channel: null };
const channel = { label: "#security", timezone: "Asia/Kolkata", status: "active" as const, lastError: null, lastSentAt: null };
const URL = "/api/v1/orgs/acme/integrations/slack";

beforeEach(() => {
  api.mockReset().mockResolvedValue({});
  refresh.mockReset();
});

describe("SlackSection", () => {
  it("saves a webhook, hidden as typed, with the chosen time zone", async () => {
    render(<SlackSection {...base} />);
    const webhook = screen.getByLabelText("Incoming webhook URL");
    expect(webhook.getAttribute("type")).toBe("password");
    fireEvent.change(webhook, { target: { value: "https://hooks" } });
    fireEvent.change(screen.getByLabelText("Channel name"), { target: { value: "#security" } });
    fireEvent.change(screen.getByLabelText("Time zone"), { target: { value: "UTC" } });
    fireEvent.click(screen.getByRole("button", { name: "Save and send a test" }));
    await vi.waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(api).toHaveBeenCalledWith(URL, { method: "PUT", body: { webhookUrl: "https://hooks", label: "#security", timezone: "UTC" } });
  });

  it("shows the channel, its failure, and disconnects", async () => {
    render(<SlackSection {...base} channel={{ ...channel, status: "error", lastError: "Slack no longer accepts this webhook." }} />);
    expect(screen.getByTestId("slack-channel").textContent).toContain("Reconnect needed");
    expect(screen.getByText("Slack no longer accepts this webhook.")).toBeTruthy();
    api.mockRejectedValueOnce(new ApiError("Not you."));
    fireEvent.click(screen.getByRole("button", { name: "Disconnect Slack" }));
    expect(await screen.findByText("Not you.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Disconnect Slack" }));
    await vi.waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(api).toHaveBeenLastCalledWith(URL, { method: "DELETE", body: {} });
  });

  it("is read-only for engineers and explains an unconfigured server", () => {
    const { rerender } = render(<SlackSection {...base} canConnect={false} channel={channel} />);
    expect(screen.queryByRole("button")).toBeNull();
    rerender(<SlackSection {...base} canConnect={false} />);
    expect(screen.getByText("No Slack channel yet. An owner or admin can connect one.")).toBeTruthy();
    rerender(<SlackSection {...base} configured={false} />);
    expect(screen.getByText(/isn't set up on this Assay server/)).toBeTruthy();
    expect(screen.queryByRole("form")).toBeNull();
  });
});
