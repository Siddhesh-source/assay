import { describe, expect, it } from "vitest";
import { createPacer } from "./pace";

describe("createPacer", () => {
  it("spaces concurrent callers by the interval and is free when off", async () => {
    let clock = 1_000;
    const waits: number[] = [];
    const pace = createPacer(6500, async (ms) => void waits.push(ms), () => clock);
    await Promise.all([pace(), pace(), pace()]);
    expect(waits).toEqual([6500, 13000]);
    clock = 30_000;
    await pace();
    expect(waits).toHaveLength(2);
    const off = createPacer(0, async () => expect.unreachable());
    await off();
  });
});
