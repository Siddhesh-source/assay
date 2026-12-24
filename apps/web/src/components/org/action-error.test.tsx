import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { ApiError } from "../../lib/client/api";
import { ActionError } from "./action-error";

const push = vi.hoisted(() => vi.fn());
const signOut = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("../../lib/client/auth-client", () => ({ authClient: { signOut } }));

it("shows other failures as they are, with nothing to sign in to", () => {
  render(<ActionError error={new ApiError("last_owner", "Someone has to own this.", null, 409)} />);
  expect(screen.getByText("Someone has to own this.")).toBeTruthy();
  expect(screen.queryByRole("button")).toBeNull();
});

it("ends the old session, then comes back to this page after signing in", async () => {
  window.history.replaceState(null, "", "/acme/settings/members?m=1");
  signOut.mockResolvedValue(undefined);
  render(<ActionError error={new ApiError("reauth_required", "", null, 401)} />);
  fireEvent.click(screen.getByRole("button", { name: "Sign in again" }));
  await waitFor(() => expect(push).toHaveBeenCalledWith("/sign-in?next=%2Facme%2Fsettings%2Fmembers%3Fm%3D1"));
  expect(signOut).toHaveBeenCalledOnce();
});
