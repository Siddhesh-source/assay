import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { GitHubSection } from "./github-section";

const base = { orgSlug: "acme", canConnect: true, configured: true, installs: [], notice: null };

describe("GitHubSection", () => {
  it("offers the install link to owners and admins when nothing is installed", () => {
    render(<GitHubSection {...base} />);
    expect(screen.getByRole("link", { name: "Install GitHub App" }).getAttribute("href")).toBe("/api/v1/orgs/acme/integrations/github/install");
  });

  it("tells other roles who can install, with no link", () => {
    render(<GitHubSection {...base} canConnect={false} />);
    expect(screen.getByText(/An owner or admin can install/)).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("says when this server has no GitHub App", () => {
    render(<GitHubSection {...base} configured={false} />);
    expect(screen.getByText(/isn't set up on this Assay server/)).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("lists installations with their status", () => {
    render(<GitHubSection {...base} installs={[{ id: "1", account: "acme", status: "active", iacFolders: {} }, { id: "2", account: "acme-labs", status: "revoked", iacFolders: {} }]} />);
    expect(screen.getByTestId("github-acme").textContent).toContain("Connected");
    expect(screen.getByTestId("github-acme-labs").textContent).toContain("Uninstalled");
    expect(screen.getByRole("link", { name: "Add GitHub organisation" })).toBeTruthy();
    // Fix folders for the connected account only.
    expect(screen.getAllByLabelText("Folders Assay may change")).toHaveLength(1);
  });

  it("explains the result of GitHub's redirect", () => {
    const { rerender } = render(<GitHubSection {...base} notice={{ kind: "connected" }} />);
    expect(screen.getByRole("status").textContent).toContain("GitHub is connected");
    rerender(<GitHubSection {...base} notice={{ kind: "error", code: "integration_claimed" }} />);
    expect(screen.getByRole("alert").textContent).toContain("already connected to another Assay organisation");
    rerender(<GitHubSection {...base} notice={{ kind: "error", code: "weird" }} />);
    expect(screen.getByRole("alert").textContent).toContain("didn't finish connecting");
  });
});
