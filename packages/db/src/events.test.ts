import { afterAll, beforeAll, describe, expect, it, inject } from "vitest";
import { listenEvents, notifyEvent, type AppEvent } from "./events";
import { newId } from "./ids";
import { closeTenantPool, withTenant } from "./tenant";

const received: AppEvent[] = [];
let listener: { close: () => Promise<void> };

beforeAll(async () => {
  process.env.DATABASE_URL = inject("appUrl");
  listener = await listenEvents(inject("appUrl"), (e) => void received.push(e));
});
afterAll(async () => {
  await listener?.close();
  await closeTenantPool();
});

const settle = () => new Promise((r) => setTimeout(r, 300));

describe("events over LISTEN/NOTIFY", () => {
  it("delivers on commit, not on rollback, and caps ids at 100", async () => {
    const orgId = newId();
    const ids = Array.from({ length: 101 }, () => newId());
    await withTenant(orgId, (tx) => notifyEvent(tx, { orgId, type: "finding.changed", ids }));
    await withTenant(orgId, async (tx) => {
      await notifyEvent(tx, { orgId, type: "run.finished", ids: [newId()] });
      throw new Error("roll back");
    }).catch(() => undefined);
    await settle();
    const mine = received.filter((e) => e.orgId === orgId);
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({ type: "finding.changed", more: true });
    expect(mine[0]?.ids).toHaveLength(100);
  });
});
