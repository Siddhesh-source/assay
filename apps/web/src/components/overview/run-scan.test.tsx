import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { ApiError } from "../../lib/client/api";
import { RunScan } from "./run-scan";

const api = vi.hoisted(() => vi.fn());
vi.mock("../../lib/client/api", async (original) => ({ ...(await original<object>()), api }));
beforeEach(() => void api.mockReset().mockResolvedValue({ jobId: "j" }));

const tooSoon = new ApiError("rate_limited", "This was scanned less than two minutes ago. Try again shortly.", null, 429);
const click = () => fireEvent.click(screen.getByRole("button", { name: "Run a scan now" }));

it("scans every connected system, and one that was just scanned doesn't hide the rest", async () => {
  api.mockRejectedValueOnce(tooSoon);
  render(<RunScan orgSlug="acme" integrationIds={["a", "b"]} />);
  click();
  expect(await screen.findByText(/Scanning/)).toBeTruthy();
  expect(api.mock.calls.map(([path]) => path as string)).toEqual(["/api/v1/orgs/acme/integrations/a/sync", "/api/v1/orgs/acme/integrations/b/sync"]);
});

it("says why when nothing started", async () => {
  api.mockRejectedValue(tooSoon);
  render(<RunScan orgSlug="acme" integrationIds={["a"]} />);
  click();
  expect(await screen.findByText(tooSoon.message)).toBeTruthy();
});
