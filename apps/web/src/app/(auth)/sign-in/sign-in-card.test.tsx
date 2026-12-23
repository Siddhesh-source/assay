import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

const magicLink = vi.hoisted(() => vi.fn());
vi.mock("../../../lib/client/auth-client", () => ({ authClient: { signIn: { magicLink, social: vi.fn() } } }));
const { SignInCard } = await import("./sign-in-card");

it.each([[500, /couldn't send an email to that address/], [429, /Too many attempts/], [400, /couldn't sign you in/]] as const)("explains a %i instead of asking for patience", async (status, text) => {
  magicLink.mockResolvedValue({ error: { status } });
  render(<SignInCard next="/" providers={{ google: false, github: false }} initialError={null} />);
  fireEvent.change(screen.getByLabelText("Work email"), { target: { value: "dev@example.com" } });
  fireEvent.click(screen.getByRole("button", { name: "Email me a link" }));
  expect(await screen.findByText(text)).toBeTruthy();
  expect(screen.queryByText("Check your inbox.")).toBeNull();
});
