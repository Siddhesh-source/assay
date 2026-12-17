import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { formatFolders, IacFoldersEditor, parseFolders } from "./iac-folders-editor";

afterEach(() => vi.unstubAllGlobals());

describe("fix folders text", () => {
  it("round-trips, with / for the repository root", () => {
    const folders = { "acme/infra": ["terraform", ""], "acme/app": ["deploy"] };
    expect(formatFolders(folders)).toBe("acme/infra: terraform, /\nacme/app: deploy");
    expect(parseFolders(`${formatFolders(folders)}\n\n`)).toEqual({ folders });
  });

  it("names the line that isn't owner/repository: folders", () => {
    expect(parseFolders("acme/infra: terraform\nacme/app")).toEqual({ error: "Line 2: write it as owner/repository: folder, folder." });
  });
});

describe("IacFoldersEditor", () => {
  it("saves the parsed folders and shows the server's refusal", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ repositories: 1 }))
      .mockResolvedValueOnce(Response.json({ error: { code: "invalid_input", message: "Folders can't contain . or .. segments.", requestId: "r" } }, { status: 400 }));
    vi.stubGlobal("fetch", fetchMock);
    render(<IacFoldersEditor orgSlug="acme" integrationId="i1" folders={{ "acme/infra": ["terraform"] }} />);
    const box = screen.getByLabelText("Folders Assay may change");
    expect((box as HTMLTextAreaElement).value).toBe("acme/infra: terraform");
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Save folders" })));
    expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/v1/orgs/acme/integrations/i1/iac-folders");
    expect(JSON.parse(String((fetchMock.mock.calls[0]?.[1] as RequestInit).body))).toEqual({ folders: { "acme/infra": ["terraform"] } });
    expect(screen.getByText(/1 repository has its own folders/)).toBeTruthy();
    fireEvent.change(box, { target: { value: "acme/infra: ../x" } });
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Save folders" })));
    expect(screen.getByRole("alert").textContent).toContain("Folders can't contain");
  });
});
