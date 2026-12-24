// @vitest-environment node
import { AppError } from "@assay/auth";
import { beforeEach, expect, it, vi } from "vitest";

const requestScan = vi.hoisted(() => vi.fn());
vi.mock("@assay/connectors", () => ({ requestScan }));
vi.mock("./ops", () => ({ getQueueClient: async () => ({}) }));
const { startFirstScan } = await import("./first-scan");
const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
const start = () => startFirstScan({ orgId: "o1", integrationId: "i1", user: { id: "u1" }, role: "owner" });

beforeEach(() => {
  requestScan.mockReset();
  log.mockClear();
});

it("asks for a scan of the system that just connected", async () => {
  await start();
  expect(requestScan).toHaveBeenCalledWith(expect.objectContaining({ orgId: "o1", integrationId: "i1", actor: { userId: "u1", role: "owner" } }));
});

it("never fails the connection: quiet when one just ran, logged when the queue is down", async () => {
  requestScan.mockRejectedValueOnce(new AppError("rate_limited", "x"));
  await expect(start()).resolves.toBeUndefined();
  expect(log).not.toHaveBeenCalled();
  requestScan.mockRejectedValueOnce(new Error("queue down"));
  await expect(start()).resolves.toBeUndefined();
  expect(log).toHaveBeenCalledOnce();
});
