import { describe, expect, it } from "vitest";
import { formatRelative } from "./format";

const now = new Date("2026-12-17T12:00:00Z");
const ago = (ms: number) => new Date(now.getTime() - ms);

describe("formatRelative", () => {
  it("says how long ago in plain words", () => {
    expect(formatRelative(ago(20_000), now)).toBe("just now");
    expect(formatRelative(ago(60_000), now)).toBe("1 minute ago");
    expect(formatRelative(ago(12 * 60_000), now)).toBe("12 minutes ago");
    expect(formatRelative(ago(3 * 3_600_000), now)).toBe("3 hours ago");
    expect(formatRelative(ago(2 * 86_400_000).toISOString(), now)).toBe("2 days ago");
  });
});
