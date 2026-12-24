// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHealthCheck } from "./health";

vi.mock("./auth", () => ({ getGlobalDb: () => ({ execute: async () => Promise.reject(new Error("connect ECONNREFUSED 10.0.0.7:5432")) }) }));

describe("health check", () => {
  let log: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    vi.useFakeTimers();
    log = vi.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.useRealTimers();
    log.mockRestore();
  });

  it("is healthy when the database answers, unhealthy when it errors", async () => {
    expect(await createHealthCheck(async () => 1)()).toBe(true);
    expect(await createHealthCheck(() => Promise.reject(new Error("down")))()).toBe(false);
  });

  it("gives up on a database that never answers", async () => {
    const result = createHealthCheck(() => new Promise(() => {}), 2000)();
    await vi.advanceTimersByTimeAsync(2000);
    expect(await result).toBe(false);
  });

  it("asks the database once for a burst of requests, then again a second later", async () => {
    const probe = vi.fn(async () => 1);
    const check = createHealthCheck(probe);
    await Promise.all(Array.from({ length: 50 }, check));
    expect(probe).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1000);
    await check();
    expect(probe).toHaveBeenCalledTimes(2);
  });

  it("tells a stranger nothing about why", async () => {
    const { GET } = await import("../../app/api/health/route");
    const response = await GET();
    expect([response.status, await response.json(), response.headers.get("cache-control")]).toEqual([503, { status: "unavailable" }, "no-store"]);
  });
});
