import { auditLog, closeTenantPool, invites, memberships, newId, users, withTenant, type Db } from "@assay/db";
import { startTestDatabase, type TestDatabase } from "@assay/db/testing";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { EmailError } from "./email";
import { AppError, type ErrorCode } from "./errors";
import { acceptInvite, createInvite, listPendingInvites, previewInvite } from "./invites";
import { changeRole, removeMember } from "./members";
import { createOrg, getOrgAccess } from "./orgs";
import type { Role } from "./roles";

let testDb: TestDatabase;
let db: Db;
let counter = 0;

beforeAll(async () => {
  testDb = await startTestDatabase();
  db = testDb.db;
  process.env.DATABASE_URL = testDb.appUrl; // withTenant's pool: app_user, so RLS is in force
});
afterAll(async () => {
  await closeTenantPool();
  await testDb?.stop();
});

const auditActions = async (orgId: string) =>
  (await withTenant(orgId, (tx) => tx.select().from(auditLog))).map((l) => l.action);

const DAY = 24 * 60 * 60 * 1000;

async function makeUser(label = "user") {
  counter += 1;
  const user = { id: newId(), email: `${label}-${counter}@example.com`, name: `${label} ${counter}` };
  await db.insert(users).values(user);
  return user;
}

async function makeOrg() {
  const owner = await makeUser("owner");
  const org = await createOrg({ userId: owner.id, name: "Acme", slug: `acme-${counter}` });
  return { owner, org, actor: { userId: owner.id, role: "owner" as Role } };
}

async function addMember(orgId: string, role: Role, accessExpiresAt: Date | null = null) {
  const user = await makeUser(role);
  await withTenant(orgId, (tx) => tx.insert(memberships).values({ orgId, userId: user.id, role, accessExpiresAt }));
  return user;
}

async function expectCode(promise: Promise<unknown>, code: ErrorCode) {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(AppError);
  expect((error as AppError).code).toBe(code);
}

describe("orgs", () => {
  it("makes the creator the owner and records it", async () => {
    const { owner, org } = await makeOrg();
    const access = await getOrgAccess(db, { userId: owner.id, slug: org.slug });
    expect(access?.role).toBe("owner");
    expect(await auditActions(org.id)).toEqual(["org.created"]);
  });

  it("rejects a slug that is already taken", async () => {
    const { org } = await makeOrg();
    const other = await makeUser();
    await expectCode(createOrg({ userId: other.id, name: "Copy", slug: org.slug }), "slug_taken");
  });

  it("gives non-members no access", async () => {
    const { org } = await makeOrg();
    const stranger = await makeUser();
    expect(await getOrgAccess(db, { userId: stranger.id, slug: org.slug })).toBeNull();
  });

  it("gives an expired auditor no access", async () => {
    const { org } = await makeOrg();
    const now = new Date();
    const auditor = await addMember(org.id, "auditor", new Date(now.getTime() + DAY));
    expect((await getOrgAccess(db, { userId: auditor.id, slug: org.slug, now }))?.role).toBe("auditor");
    const later = new Date(now.getTime() + 2 * DAY);
    expect(await getOrgAccess(db, { userId: auditor.id, slug: org.slug, now: later })).toBeNull();
  });
});

describe("invites", () => {
  it("saves nothing when the email can't be delivered", async () => {
    const { org, actor } = await makeOrg();
    const invite = (deliver: () => Promise<void>) => createInvite({ actor, orgId: org.id, email: "New@Example.com", role: "engineer", deliver });
    await expect(invite(() => Promise.reject(new EmailError("sender", "status 403")))).rejects.toBeInstanceOf(EmailError);
    expect(await listPendingInvites(org.id)).toEqual([]);
    expect(await auditActions(org.id)).toEqual(["org.created"]);
    const sent: string[] = [];
    const { token } = await createInvite({ actor, orgId: org.id, email: "New@Example.com", role: "engineer", deliver: async (t, to) => void sent.push(t, to) });
    expect(sent).toEqual([token, "new@example.com"]);
    expect(await listPendingInvites(org.id)).toHaveLength(1);
  });

  it("invite → accept gives the invited role", async () => {
    const { org, actor } = await makeOrg();
    const invitee = await makeUser("invitee");
    const { token } = await createInvite({ actor, orgId: org.id, email: invitee.email.toUpperCase(), role: "engineer" });

    expect((await previewInvite(db, token)).status).toBe("valid");
    const result = await acceptInvite(db, { token, user: invitee });
    expect(result).toEqual({ orgSlug: org.slug, role: "engineer" });
    expect((await getOrgAccess(db, { userId: invitee.id, slug: org.slug }))?.role).toBe("engineer");

    const actions = await auditActions(org.id);
    expect(actions).toEqual(expect.arrayContaining(["member.invited", "invite.accepted"]));
  });

  it("stores only the token hash", async () => {
    const { org, actor } = await makeOrg();
    const { token, invite } = await createInvite({ actor, orgId: org.id, email: "hash@example.com", role: "admin" });
    const [row] = await withTenant(org.id, (tx) => tx.select().from(invites).where(eq(invites.id, invite.id)));
    expect(row?.tokenHash).toHaveLength(32);
    expect(JSON.stringify(row)).not.toContain(token);
  });

  it("rejects an expired invite", async () => {
    const { org, actor } = await makeOrg();
    const invitee = await makeUser();
    const { token } = await createInvite({ actor, orgId: org.id, email: invitee.email, role: "engineer" });
    const eightDaysLater = new Date(Date.now() + 8 * DAY);
    expect((await previewInvite(db, token, eightDaysLater)).status).toBe("expired");
    await expectCode(acceptInvite(db, { token, user: invitee, now: eightDaysLater }), "invite_expired");
  });

  it("rejects a reused invite", async () => {
    const { org, actor } = await makeOrg();
    const invitee = await makeUser();
    const { token } = await createInvite({ actor, orgId: org.id, email: invitee.email, role: "engineer" });
    await acceptInvite(db, { token, user: invitee });
    await expectCode(acceptInvite(db, { token, user: invitee }), "invite_used");
    expect((await previewInvite(db, token)).status).toBe("used");
  });

  it("rejects an invite opened by a different account", async () => {
    const { org, actor } = await makeOrg();
    const { token } = await createInvite({ actor, orgId: org.id, email: "someone@example.com", role: "engineer" });
    const intruder = await makeUser("intruder");
    await expectCode(acceptInvite(db, { token, user: intruder }), "invite_email_mismatch");
  });

  it("rejects unknown and malformed tokens without detail", async () => {
    const user = await makeUser();
    await expectCode(acceptInvite(db, { token: "A".repeat(43), user }), "invite_invalid");
    await expectCode(acceptInvite(db, { token: "nope", user }), "invite_invalid");
    expect(await previewInvite(db, "nope")).toEqual({ status: "invalid" });
  });

  it("requires an expiry of at most 180 days for auditors", async () => {
    const { org, actor } = await makeOrg();
    const base = { actor, orgId: org.id, email: "auditor@example.com", role: "auditor" as const };
    await expectCode(createInvite(base), "expiry_required");
    await expectCode(createInvite({ ...base, accessExpiresAt: new Date(Date.now() + 181 * DAY) }), "expiry_invalid");
    const ok = await createInvite({ ...base, accessExpiresAt: new Date(Date.now() + 90 * DAY) });
    expect(ok.invite.accessExpiresAt).not.toBeNull();
  });

  it("does not let engineers or auditors invite", async () => {
    const { org } = await makeOrg();
    const engineer = await addMember(org.id, "engineer");
    const auditor = await addMember(org.id, "auditor", new Date(Date.now() + DAY));
    const input = { orgId: org.id, email: "x@example.com", role: "engineer" as const };
    await expectCode(createInvite({ ...input, actor: { userId: engineer.id, role: "engineer" } }), "forbidden");
    await expectCode(createInvite({ ...input, actor: { userId: auditor.id, role: "auditor" } }), "forbidden");
  });

  it("does not let admins invite owners", async () => {
    const { org } = await makeOrg();
    const admin = await addMember(org.id, "admin");
    await expectCode(
      createInvite({ actor: { userId: admin.id, role: "admin" }, orgId: org.id, email: "o@example.com", role: "owner" }),
      "forbidden",
    );
  });
});

describe("members", () => {
  it("rejects removing the last owner", async () => {
    const { owner, org, actor } = await makeOrg();
    await expectCode(removeMember({ actor, orgId: org.id, userId: owner.id }), "last_owner");
  });

  it("rejects demoting the last owner", async () => {
    const { owner, org, actor } = await makeOrg();
    await expectCode(changeRole({ actor, orgId: org.id, userId: owner.id, role: "admin" }), "last_owner");
  });

  it("allows removing an owner when another remains", async () => {
    const { org, actor } = await makeOrg();
    const second = await addMember(org.id, "owner");
    await removeMember({ actor, orgId: org.id, userId: second.id });
    expect(await getOrgAccess(db, { userId: second.id, slug: org.slug })).toBeNull();
  });

  it("keeps an owner when two owners demote each other at once", async () => {
    const { owner, org } = await makeOrg();
    const second = await addMember(org.id, "owner");
    const results = await Promise.allSettled([
      changeRole({ actor: { userId: owner.id, role: "owner" }, orgId: org.id, userId: second.id, role: "engineer" }),
      changeRole({ actor: { userId: second.id, role: "owner" }, orgId: org.id, userId: owner.id, role: "engineer" }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const owners = await withTenant(org.id, (tx) =>
      tx.select().from(memberships).where(eq(memberships.role, "owner")),
    );
    expect(owners).toHaveLength(1);
  });

  it("changes a role and records it", async () => {
    const { org, actor } = await makeOrg();
    const engineer = await addMember(org.id, "engineer");
    await changeRole({ actor, orgId: org.id, userId: engineer.id, role: "admin" });
    expect((await getOrgAccess(db, { userId: engineer.id, slug: org.slug }))?.role).toBe("admin");
    const [entry] = await withTenant(org.id, (tx) =>
      tx.select().from(auditLog).where(eq(auditLog.action, "member.role_changed")),
    );
    expect(entry?.details).toMatchObject({ from: "engineer", to: "admin" });
  });

  it("does not let auditors change anything", async () => {
    const { owner, org } = await makeOrg();
    const auditor = await addMember(org.id, "auditor", new Date(Date.now() + DAY));
    const actor = { userId: auditor.id, role: "auditor" as Role };
    await expectCode(changeRole({ actor, orgId: org.id, userId: owner.id, role: "admin" }), "forbidden");
    await expectCode(removeMember({ actor, orgId: org.id, userId: owner.id }), "forbidden");
  });

  it("does not let admins demote or remove owners", async () => {
    const { owner, org } = await makeOrg();
    const admin = await addMember(org.id, "admin");
    const actor = { userId: admin.id, role: "admin" as Role };
    await expectCode(changeRole({ actor, orgId: org.id, userId: owner.id, role: "engineer" }), "forbidden");
    await expectCode(removeMember({ actor, orgId: org.id, userId: owner.id }), "forbidden");
  });
});
