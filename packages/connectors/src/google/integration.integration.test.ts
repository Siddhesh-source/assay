import { createOrg } from "@assay/auth";
import { auditLog, closeTenantPool, integrations, newId, users, withTenant } from "@assay/db";
import { startTestDatabase, type TestDatabase } from "@assay/db/testing";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GOOGLE_SCOPES } from "./oauth";
import { createMemoryKeyService, openSecret } from "../secrets";
import { completeGoogleConnect, setDepartedPeople } from "./integration";
import { emailHash } from "./snapshot";

let testDb: TestDatabase;
let counter = 0;

beforeAll(async () => {
  testDb = await startTestDatabase();
  process.env.DATABASE_URL = testDb.appUrl;
});
afterAll(async () => {
  await closeTenantPool();
  await testDb?.stop();
});

async function setup(kind: "google" | "aws" = "google") {
  counter += 1;
  const userId = newId();
  await testDb.db.insert(users).values({ id: userId, email: `gw-owner-${counter}@example.com`, name: "Owner" });
  const org = await createOrg({ userId, name: "Acme", slug: `acme-gw-${counter}` });
  const integrationId = newId();
  await withTenant(org.id, (tx) =>
    tx.insert(integrations).values({ id: integrationId, orgId: org.id, kind, externalRef: kind === "google" ? "C0abc" : "123456789012", status: "active", config: { customerId: "C0abc" } }),
  );
  return { org, owner: { userId, role: "owner" as const }, integrationId };
}

describe("departed people", () => {
  it("stores only salted hashes, deduplicated, and audits the count", async () => {
    const { org, owner, integrationId } = await setup();
    expect(await setDepartedPeople({ actor: owner, orgId: org.id, integrationId, emails: ["Ivy@Acme.com", "ivy@acme.com", "zed@acme.com"] })).toEqual({ count: 2 });
    const [row] = await withTenant(org.id, (tx) => tx.select().from(integrations));
    expect(row?.config).toEqual({ customerId: "C0abc", departed: [emailHash(org.id, "ivy@acme.com"), emailHash(org.id, "zed@acme.com")].sort() });
    expect(JSON.stringify(row)).not.toContain("acme.com");
    const audit = await withTenant(org.id, (tx) => tx.select().from(auditLog));
    expect(audit.find((a) => a.action === "integration.departed_updated")?.details).toEqual({ kind: "google", count: 2 });
  });

  it("refuses other roles and non-Google integrations", async () => {
    const google = await setup();
    await expect(setDepartedPeople({ actor: { userId: google.owner.userId, role: "engineer" }, orgId: google.org.id, integrationId: google.integrationId, emails: [] })).rejects.toMatchObject({ code: "forbidden" });
    const aws = await setup("aws");
    await expect(setDepartedPeople({ actor: aws.owner, orgId: aws.org.id, integrationId: aws.integrationId, emails: ["a@b.co"] })).rejects.toMatchObject({ code: "not_found" });
  });
});

describe("Google connect callback", () => {
  const client = { clientId: "cid", clientSecret: "cs", redirectUri: "https://assay.test/cb" };
  /** Google for one Workspace (C0new): a code becomes a refresh token; the directory names the customer. */
  const google = (customerId: string): typeof fetch => async (input) => {
    const url = String(input);
    if (url === "https://oauth2.googleapis.com/token") return Response.json({ access_token: "ya29.a", refresh_token: "1//refresh-secret", scope: GOOGLE_SCOPES.join(" ") });
    if (url.startsWith("https://admin.googleapis.com/admin/directory/v1/users")) return Response.json({ users: [{ primaryEmail: "a@acme.com", creationTime: "2025-01-01T00:00:00Z", customerId }] });
    throw new Error(`unexpected ${url}`);
  };

  it("stores the refresh token only sealed, bound to this org and integration", async () => {
    const { org, owner } = await setup("aws");
    const keys = createMemoryKeyService();
    const { integrationId, customerId } = await completeGoogleConnect({ fetch: google("C0new"), client, keys, code: "c", actor: owner, orgId: org.id });
    expect(customerId).toBe("C0new");
    const [row] = await withTenant(org.id, (tx) => tx.select().from(integrations).where(eq(integrations.id, integrationId)));
    expect(row).toMatchObject({ kind: "google", externalRef: "C0new", status: "active", config: { customerId: "C0new" } });
    expect(Buffer.from(row?.wrappedSecret ?? []).includes(Buffer.from("refresh-secret"))).toBe(false);
    expect(JSON.stringify(row?.config)).not.toContain("refresh");
    expect(await openSecret(keys, row?.wrappedSecret ?? new Uint8Array(), { orgId: org.id, integrationId })).toBe("1//refresh-secret");
  });

  it("keeps the departed list on reconnect, and refuses a Workspace another org holds", async () => {
    const a = await setup("aws");
    const keys = createMemoryKeyService();
    const first = await completeGoogleConnect({ fetch: google("C0shared"), client, keys, code: "c", actor: a.owner, orgId: a.org.id });
    await setDepartedPeople({ actor: a.owner, orgId: a.org.id, integrationId: first.integrationId, emails: ["x@acme.com"] });
    const again = await completeGoogleConnect({ fetch: google("C0shared"), client, keys, code: "c", actor: a.owner, orgId: a.org.id });
    expect(again.integrationId).toBe(first.integrationId);
    const [row] = await withTenant(a.org.id, (tx) => tx.select().from(integrations).where(eq(integrations.id, first.integrationId)));
    expect((row?.config as { departed?: string[] }).departed).toHaveLength(1);

    const b = await setup("aws");
    await expect(completeGoogleConnect({ fetch: google("C0shared"), client, keys, code: "c", actor: b.owner, orgId: b.org.id })).rejects.toMatchObject({ code: "integration_claimed" });
  });
});
