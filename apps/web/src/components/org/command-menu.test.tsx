import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { appCommands } from "./nav";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
const { CommandMenu, matching } = await import("./command-menu");
const commands = appCommands("acme");
beforeEach(() => push.mockReset());

describe("CommandMenu", () => {
  it("opens with Ctrl K, filters, and goes with the keyboard", () => {
    render(<CommandMenu commands={commands} />);
    fireEvent.keyDown(document, { key: "k", ctrlKey: true });
    const input = screen.getByRole("combobox", { name: "Go to a page" });
    fireEvent.change(input, { target: { value: "slack" } });
    expect(screen.getAllByRole("option")).toHaveLength(1);
    fireEvent.keyDown(input, { key: "Enter" });
    expect(push).toHaveBeenCalledWith("/acme/settings/integrations");
    expect(screen.queryByRole("combobox")).toBeNull();
  });

  it("moves through the list and wraps", () => {
    render(<CommandMenu commands={commands} />);
    fireEvent.click(screen.getByRole("button", { name: /Go to/ }));
    const input = screen.getByRole("combobox");
    fireEvent.keyDown(input, { key: "ArrowUp" });
    expect(screen.getAllByRole("option").at(-1)?.getAttribute("aria-selected")).toBe("true");
    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(screen.getAllByRole("option")[0]?.getAttribute("aria-selected")).toBe("true");
  });

  it("says when nothing matches", () => {
    render(<CommandMenu commands={commands} />);
    fireEvent.click(screen.getByRole("button", { name: /Go to/ }));
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "zzz" } });
    fireEvent.keyDown(screen.getByRole("combobox"), { key: "Enter" });
    expect(screen.getByText("Nothing called “zzz”.")).toBeTruthy();
    expect(push).not.toHaveBeenCalled();
  });

  it("matches every word, in any order", () => {
    expect(matching(commands, "page trust").map((c) => c.label)).toEqual(["Trust page"]);
  });
});
