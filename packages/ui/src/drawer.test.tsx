import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { Drawer, DrawerContent, DrawerTrigger } from "./drawer";

describe("Drawer", () => {
  it("puts focus on the panel, not on a button, and gives it back on close", async () => {
    render(
      <Drawer>
        <DrawerTrigger>Open</DrawerTrigger>
        <DrawerContent title="Bucket can be made public">
          <button type="button">Approve</button>
        </DrawerContent>
      </Drawer>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Open" }));
    expect(document.activeElement).toBe(screen.getByRole("dialog", { name: "Bucket can be made public" }));
    await userEvent.tab();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Close" }));
    await userEvent.tab();
    expect(document.activeElement).toBe(screen.getByRole("region", { name: "Contents" })); // arrow keys scroll it
    await userEvent.keyboard("{Escape}");
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Open" }));
  });
});
