import { describe, expect, it } from "vitest";
import { safeNextPath } from "./safe-next";

describe("safeNextPath", () => {
  it.each([
    ["/acme/settings/members", "/acme/settings/members"],
    ["/invite/abc?x=1", "/invite/abc?x=1"],
    [undefined, "/"],
    ["", "/"],
    ["//evil.example", "/"],
    ["/\\evil.example", "/"],
    ["/\t/evil.example", "/"],
    ["/\n/evil.example", "/"],
    ["/\r\n\\evil.example", "/"],
    ["/.//evil.example", "/"],
    ["/acme/..//evil.example", "/"],
    ["/acme?next=//evil.example", "/acme?next=//evil.example"],
    ["https://evil.example", "/"],
    ["javascript:alert(1)", "/"],
  ])("%s → %s", (input, expected) => {
    expect(safeNextPath(input)).toBe(expected);
  });
});
