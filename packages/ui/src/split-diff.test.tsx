import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { SplitDiff } from "./split-diff";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "./tabs";

describe("SplitDiff", () => {
  it("labels the table and speaks changes as added and removed", () => {
    render(
      <SplitDiff
        label="infra/s3.tf"
        rows={[
          { kind: "gap", lines: 4 },
          { kind: "row", left: { no: 5, text: "acl = public", kind: "del" }, right: { no: 5, text: "acl = private", kind: "add" } },
          { kind: "row", left: null, right: { no: 6, text: "}", kind: "add" } },
        ]}
      />,
    );
    const table = screen.getByRole("table", { name: "infra/s3.tf" });
    expect(within(table).getByText("4 unchanged lines")).toBeTruthy();
    const cells = within(table).getAllByRole("cell");
    expect(cells.some((c) => c.textContent?.includes("Removed: acl = public"))).toBe(true);
    expect(cells.some((c) => c.textContent?.includes("Added: acl = private"))).toBe(true);
    expect(table.querySelectorAll('[data-kind="empty"]')).toHaveLength(1);
  });
});

describe("Tabs", () => {
  it("switches panels with the keyboard", async () => {
    render(
      <Tabs defaultValue="details">
        <TabsList aria-label="Finding">
          <TabsTrigger value="details">Details</TabsTrigger>
          <TabsTrigger value="fix">Proposed fix</TabsTrigger>
        </TabsList>
        <TabsContent value="details">Details panel</TabsContent>
        <TabsContent value="fix">Fix panel</TabsContent>
      </Tabs>,
    );
    screen.getByRole("tab", { name: "Details" }).focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(screen.getByRole("tab", { name: "Proposed fix" }).getAttribute("aria-selected")).toBe("true");
    expect(screen.getByRole("tabpanel").textContent).toBe("Fix panel");
  });
});
