import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import DesignPage from "./page";

function scope(theme: "light" | "dark") {
  return screen.getByRole("region", { name: `${theme} theme` });
}

describe("/design", () => {
  it.each(["light", "dark"] as const)("renders every primitive in the %s theme", (theme) => {
    render(<DesignPage />);
    const region = scope(theme);
    const q = within(region);

    expect(region.getAttribute("data-theme")).toBe(theme);
    // Button: three variants in two sizes, plus disabled.
    for (const name of ["Approve fix", "Run a scan now", "Discard"]) {
      const buttons = q.getAllByRole("button", { name });
      expect(buttons.map((b) => b.dataset.size).sort()).toEqual(["md", "sm"]);
    }
    expect(q.getAllByRole("button", { name: "Disabled" }).every((b) => b.hasAttribute("disabled"))).toBe(true);
    // Badge: every tone.
    for (const tone of ["neutral", "accent", "pass", "warn", "critical"]) {
      expect(region.querySelector(`[data-tone="${tone}"]`)).not.toBeNull();
    }
    // Kbd, Table, Ring, HashChip, Tooltip and Drawer triggers.
    expect(region.querySelectorAll("kbd").length).toBeGreaterThanOrEqual(4);
    expect(q.getByRole("table")).toBeTruthy();
    expect(q.getAllByRole("meter").length).toBe(5);
    expect(q.getAllByRole("button", { name: /, copy evidence hash$/ }).length).toBeGreaterThanOrEqual(5);
    expect(q.getByRole("button", { name: "Hover or focus me" })).toBeTruthy();
    expect(q.getByRole("button", { name: "Open finding" })).toBeTruthy();
    // Renders every primitive; on a busy CI runner this takes ~6 s, past the 5 s default.
  }, 20_000);

  it("opens the drawer inside its own theme", async () => {
    render(<DesignPage />);
    const dark = scope("dark");

    fireEvent.click(within(dark).getByRole("button", { name: "Open finding" }));

    const dialog = await screen.findByRole("dialog", { name: "Two people can push to main without review" });
    expect(dark.contains(dialog)).toBe(true);
    expect(dialog.closest("[data-theme]")?.getAttribute("data-theme")).toBe("dark");
  });

  it("re-test moves the ring to a new value", () => {
    render(<DesignPage />);
    const light = within(scope("light"));
    const meter = light.getByRole("meter", { name: "Controls passing" });
    const before = meter.getAttribute("aria-valuenow");

    fireEvent.click(light.getByRole("button", { name: "Re-test" }));

    expect(meter.getAttribute("aria-valuenow")).not.toBe(before);
  });
});
