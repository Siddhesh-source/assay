import { describe, expect, it } from "vitest";
import { appNav, currentHref, settingsItem, type NavItem } from "./nav";

const items = [...appNav("acme"), settingsItem("acme")];

describe("currentHref", () => {
  it("marks a page and the pages under it", () => {
    expect(currentHref(items, "/acme/policies")).toBe("/acme/policies");
    expect(currentHref(items, "/acme/policies/access-control")).toBe("/acme/policies");
  });

  it("marks Settings on every settings page", () => {
    expect(currentHref(items, "/acme/settings/members")).toBe("/acme/settings/integrations");
    expect(currentHref(items, "/acme/settings/integrations")).toBe("/acme/settings/integrations");
  });

  it("marks nothing on a page outside the menu", () => {
    expect(currentHref(items, "/acme/setup")).toBeNull();
    expect(currentHref(items, "/acme/findings-old")).toBeNull();
  });

  it("prefers the page over a root item that contains it", () => {
    const portal: NavItem[] = [
      { href: "/audit/acme", label: "Controls", icon: "controls" },
      { href: "/audit/acme/evidence", label: "Evidence", icon: "evidence" },
    ];
    expect(currentHref(portal, "/audit/acme")).toBe("/audit/acme");
    expect(currentHref(portal, "/audit/acme/evidence")).toBe("/audit/acme/evidence");
  });
});
