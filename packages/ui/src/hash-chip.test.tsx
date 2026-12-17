import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HashChip, formatHash } from "./hash-chip";

const HASH = "9f2c4e1ab37d0c55e8a1f6b2d94c7e03a5b8f1c2d3e4f5a6b7c8d9e0f1a2b3c4";

describe("formatHash", () => {
  it("keeps the first 4 and last 4 characters", () => {
    expect(formatHash(HASH)).toBe("9f2c…b3c4");
  });

  it("shows short values whole", () => {
    expect(formatHash("abc123")).toBe("abc123");
    expect(formatHash("123456789")).toBe("123456789");
  });
});

describe("HashChip", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders the truncated hash and exposes the full value", () => {
    render(<HashChip hash={HASH} label="evidence hash" />);
    const button = screen.getByRole("button", { name: "9f2c…b3c4, copy evidence hash" });
    expect(button.textContent).toContain("9f2c…b3c4");
    expect(button.getAttribute("title")).toBe(HASH);
  });

  it("copies the full hash on click and announces it", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    render(<HashChip hash={HASH} />);

    await act(async () => {
      fireEvent.click(screen.getByRole("button"));
    });

    expect(writeText).toHaveBeenCalledWith(HASH);
    expect(screen.getByRole("status").textContent).toBe("Copied");
  });

  it("stays quiet when the clipboard is denied", async () => {
    const writeText = vi.fn().mockRejectedValue(new Error("denied"));
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    render(<HashChip hash={HASH} />);

    await act(async () => {
      fireEvent.click(screen.getByRole("button"));
    });

    expect(screen.getByRole("status").textContent).toBe("");
  });

  it("links to the record when given an href", () => {
    render(<HashChip hash={HASH} href="/evidence/4812" />);
    expect(screen.getByRole("link").getAttribute("href")).toBe("/evidence/4812");
  });
});
