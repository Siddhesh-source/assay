import { agentRuns, closeTenantPool, findings, newId, orgs, withTenant } from "@assay/db";
import { startTestDatabase, type TestDatabase } from "@assay/db/testing";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";
import { createFakeProvider } from "./fake";
import { generate, type AgentSpec } from "./generate";
import { dbRunLogger } from "./run-log";

let testDb: TestDatabase;
beforeAll(async () => {
  testDb = await startTestDatabase();
  process.env.DATABASE_URL = testDb.appUrl;
});
afterAll(async () => {
  await closeTenantPool();
  await testDb?.stop();
});

async function org() {
  const id = newId();
  await testDb.db.insert(orgs).values({ id, name: "Org", slug: `org-${id.slice(-12)}` });
  return id;
}

const echo: AgentSpec<{ topic: string }, { text: string }> = {
  id: "test.echo",
  promptVersion: "3",
  tier: "fast",
  temperature: 0.2,
  maxTokens: 100,
  input: z.object({ topic: z.string() }),
  output: z.object({ text: z.string() }),
  render: ({ topic }) => ({ system: "Say something.", user: `<topic>${topic}</topic>` }),
};

describe("agent_runs", () => {
  it("logs every attempt for the org, with the prompt only as a hash", async () => {
    const orgId = await org();
    const provider = createFakeProvider(["nope", '{"text":"ok"}']);
    await generate(echo, { topic: "confidential-roadmap" }, { orgId, providerFor: () => provider, log: dbRunLogger(orgId) });
    const rows = await withTenant(orgId, (tx) => tx.select().from(agentRuns).orderBy(agentRuns.createdAt));
    expect(rows.map((r) => [r.agent, r.promptVersion, r.provider, r.model, r.valid])).toEqual([
      ["test.echo", "3", "fake", "fake-model", false],
      ["test.echo", "3", "fake", "fake-model", true],
    ]);
    expect(rows[0]?.inputSha256).toBe(rows[1]?.inputSha256);
    expect(JSON.stringify(rows)).not.toContain("confidential-roadmap");
  });

  it("is invisible to other tenants and can't be written for them", async () => {
    const mine = await org();
    const theirs = await org();
    await dbRunLogger(mine)({ agent: "a", promptVersion: "1", provider: "fake", model: "m", inputSha256: "0".repeat(64), output: {}, valid: true, usage: { tokensIn: 1, tokensOut: 1 }, latencyMs: 1 });
    expect(await withTenant(theirs, (tx) => tx.select().from(agentRuns).where(eq(agentRuns.orgId, mine)))).toEqual([]);
    await expect(
      withTenant(theirs, (tx) =>
        tx.insert(agentRuns).values({ id: newId(), orgId: mine, agent: "a", promptVersion: "1", provider: "f", model: "m", inputSha256: "0".repeat(64), output: {}, valid: true, tokensIn: 0, tokensOut: 0, latencyMs: 0 }),
      ),
    ).rejects.toThrow();
  });

  it("can't be rewritten by the app, and refuses an input that isn't a sha256", async () => {
    const orgId = await org();
    await dbRunLogger(orgId)({ agent: "a", promptVersion: "1", provider: "fake", model: "m", inputSha256: "a".repeat(64), output: {}, valid: false, usage: { tokensIn: 1, tokensOut: 1 }, latencyMs: 1 });
    const code = (e: unknown) => (e as { cause?: { code?: string } }).cause?.code;
    await expect(withTenant(orgId, (tx) => tx.update(agentRuns).set({ valid: true }))).rejects.toSatisfy((e) => code(e) === "42501");
    await expect(withTenant(orgId, (tx) => tx.execute(sql`delete from agent_runs where created_at < now() + interval '1 day'`))).resolves.toBeDefined();
    await expect(dbRunLogger(orgId)({ agent: "a", promptVersion: "1", provider: "f", model: "m", inputSha256: "the prompt itself", output: {}, valid: true, usage: { tokensIn: 0, tokensOut: 0 }, latencyMs: 0 })).rejects.toThrow();
  });

  it("findings start unexplained", async () => {
    const cols = await testDb.db.execute<{ column_name: string; is_nullable: string }>(
      sql`select column_name, is_nullable from information_schema.columns where table_name = 'findings' and column_name in ('explanation', 'explained_at') order by column_name`,
    );
    expect(cols.rows).toEqual([
      { column_name: "explained_at", is_nullable: "YES" },
      { column_name: "explanation", is_nullable: "YES" },
    ]);
    expect(findings.explanation.name).toBe("explanation");
  });
});
