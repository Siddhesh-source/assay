import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, inject } from "vitest";
import { createDb } from "./client";
import { newId } from "./ids";
import * as s from "./schema";
import { listSweepTargets } from "./sweep";
import { closeTenantPool, withTenant } from "./tenant";

const PERMISSION_DENIED = "42501";
let app: ReturnType<typeof createDb>;

async function org(statuses: ("pending" | "active" | "error" | "revoked")[]) {
  const orgId = newId();
  await app.db.insert(s.orgs).values({ id: orgId, name: "Sweep", slug: `sweep-${orgId.slice(-12)}` });
  const ids = statuses.map(() => newId());
  await withTenant(orgId, (tx) =>
    tx.insert(s.integrations).values(statuses.map((status, i) => ({ id: ids[i] ?? "", orgId, kind: "aws" as const, externalRef: newId(), status }))),
  );
  return { orgId, ids };
}

const sqlState = (error: unknown) => (error as { cause?: { code?: string } }).cause?.code;

beforeAll(() => {
  process.env.DATABASE_URL = inject("appUrl");
  app = createDb(inject("appUrl"), { max: 2 });
});
afterAll(async () => {
  await app.close();
  await closeTenantPool();
});

describe("sweep targets", () => {
  it("lists active integrations from every org, ids and kind only", async () => {
    const a = await org(["active", "pending"]);
    const b = await org(["error", "active", "revoked"]);
    const targets = await listSweepTargets();
    const mine = targets.filter((t) => t.orgId === a.orgId || t.orgId === b.orgId);
    expect(mine).toEqual(
      expect.arrayContaining([
        { orgId: a.orgId, integrationId: a.ids[0], kind: "aws" },
        { orgId: b.orgId, integrationId: b.ids[1], kind: "aws" },
      ]),
    );
    expect(mine).toHaveLength(2);
  });

  it("leaves RLS as it was: no tenant set, no integrations", async () => {
    await org(["active"]);
    const { rows } = await app.db.execute<{ n: number }>(sql`select count(*)::int as n from integrations`);
    expect(rows).toEqual([{ n: 0 }]);
  });
});

describe("pgboss schema", () => {
  it("app_user may create tables in pgboss, never in public", async () => {
    await app.db.execute(sql`create table pgboss.probe_${sql.raw(newId().replaceAll("-", ""))} (id int)`);
    await expect(app.db.execute(sql`create table public.probe (id int)`)).rejects.toSatisfy((e) => sqlState(e) === PERMISSION_DENIED);
  });
});
