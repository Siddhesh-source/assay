import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => vi.fn());
const refresh = vi.hoisted(() => vi.fn());
vi.mock("../../lib/client/api", () => ({ api, ApiError: class ApiError extends Error {} }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
const { ApiError } = (await import("../../lib/client/api")) as unknown as { ApiError: new (m: string) => Error };
const { AcceptPolicy } = await import("./accept-policy");

const base = { orgSlug: "acme", policyKey: "encryption", viewing: 2, canAccept: true, acceptance: { version: 2, accepted: 1, people: 3, mineAt: null } };
beforeEach(() => {
  api.mockReset().mockResolvedValue({});
  refresh.mockReset();
});

describe("AcceptPolicy", () => {
  it("accepts the version on screen, and shows a refusal", async () => {
    api.mockRejectedValueOnce(new ApiError("Version 3 is the one in force."));
    render(<AcceptPolicy {...base} />);
    const button = screen.getByRole("button", { name: "I've read and accept this policy" });
    fireEvent.click(button);
    expect(await screen.findByText("Version 3 is the one in force.")).toBeTruthy();
    fireEvent.click(button);
    await vi.waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(api).toHaveBeenLastCalledWith("/api/v1/orgs/acme/policies/encryption/accept", { method: "POST", body: { version: 2 } });
  });

  it("sends someone looking at a newer draft to the version in force", () => {
    render(<AcceptPolicy {...base} viewing={3} />);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByRole("link", { name: "Read version 2" }).getAttribute("href")).toBe("/acme/policies/encryption?v=2");
  });

  it("says when you already have", () => {
    render(<AcceptPolicy {...base} acceptance={{ ...base.acceptance, accepted: 2, mineAt: "2026-12-20T00:00:00Z" }} />);
    expect(screen.getByTestId("policy-acceptance").textContent).toContain("You accepted version 2 on 20 Dec 2026. Accepted by 2 of 3.");
    expect(screen.queryByRole("button")).toBeNull();
  });
});
