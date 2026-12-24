import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Button } from "./button";

describe("Button", () => {
  it("defaults to a secondary md button of type=button", () => {
    render(<Button>Run a scan now</Button>);
    const button = screen.getByRole("button", { name: "Run a scan now" });
    expect(button.getAttribute("type")).toBe("button");
    expect(button.dataset.variant).toBe("secondary");
    expect(button.dataset.size).toBe("md");
  });

  it("applies variant and size", () => {
    render(
      <Button variant="primary" size="sm">
        Approve
      </Button>,
    );
    const button = screen.getByRole("button", { name: "Approve" });
    expect(button.className).toContain("bg-accent");
    expect(button.className).toContain("h-8");
  });

  it("renders its child when asChild is set", () => {
    render(
      <Button asChild variant="ghost">
        <a href="/evidence">Evidence</a>
      </Button>,
    );
    const link = screen.getByRole("link", { name: "Evidence" });
    expect(link.getAttribute("href")).toBe("/evidence");
    expect(link.dataset.variant).toBe("ghost");
  });
});
