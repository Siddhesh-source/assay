import { ROLES as DB_ROLES } from "@assay/db/schema";
import { describe, expect, it } from "vitest";
import { ACTIONS, ALL_ACTIONS, can, canAssignRole, canManageMember, isMembershipActive, ROLES, type Action } from "./roles";

// Expected grants, written out by hand: owner, admin, engineer, auditor.
const Y = true;
const N = false;
const MATRIX: Record<Action, [boolean, boolean, boolean, boolean]> = {
  "org:read": [Y, Y, Y, Y],
  "org:update": [Y, Y, N, N],
  "org:delete": [Y, N, N, N],
  "member:read": [Y, Y, Y, Y],
  "member:invite": [Y, Y, N, N],
  "member:change-role": [Y, Y, N, N],
  "member:remove": [Y, Y, N, N],
  "integration:read": [Y, Y, Y, Y],
  "integration:create": [Y, Y, N, N],
  "integration:verify": [Y, Y, N, N],
  "integration:sync": [Y, Y, Y, N],
  "control:read": [Y, Y, Y, Y],
  "finding:read": [Y, Y, Y, Y],
  "remediation:create": [Y, Y, Y, N],
  "remediation:approve": [Y, Y, Y, N],
  "risk:accept": [Y, N, N, N],
  "evidence:read": [Y, Y, Y, Y],
  "ledger:verify": [Y, N, N, Y],
  "document:read": [Y, Y, Y, Y],
  "document:create": [Y, Y, N, N],
  "document:approve": [Y, Y, N, N],
  "policy:accept": [true, true, true, false],
  "audit-log:read": [Y, Y, N, Y],
};

const cases = ALL_ACTIONS.flatMap((action) =>
  ROLES.map((role, i) => ({ role, action, expected: MATRIX[action][i] })),
);

describe("permission map", () => {
  it("covers every action exactly", () => {
    expect(Object.keys(MATRIX).sort()).toEqual([...ALL_ACTIONS].sort());
  });

  it("uses the same roles as the database", () => {
    expect([...ROLES]).toEqual([...DB_ROLES]);
  });

  it.each(cases)("$role → $action = $expected", ({ role, action, expected }) => {
    expect(can(role, action)).toBe(expected);
  });

  it("gives auditors no action that mutates anything", () => {
    const writes = ALL_ACTIONS.filter((a) => ACTIONS[a].mutates && can("auditor", a));
    expect(writes).toEqual([]);
  });
});

describe("role assignment", () => {
  it.each([
    ["owner", "owner", true],
    ["owner", "auditor", true],
    ["admin", "owner", false],
    ["admin", "admin", true],
    ["admin", "engineer", true],
    ["engineer", "engineer", false],
    ["auditor", "auditor", false],
  ] as const)("%s may assign %s: %s", (actor, target, expected) => {
    expect(canAssignRole(actor, target)).toBe(expected);
  });

  it("stops admins from managing owners", () => {
    expect(canManageMember("admin", "owner")).toBe(false);
    expect(canManageMember("admin", "engineer")).toBe(true);
    expect(canManageMember("owner", "owner")).toBe(true);
    expect(canManageMember("engineer", "auditor")).toBe(false);
  });
});

describe("isMembershipActive", () => {
  const now = new Date("2026-12-17T12:00:00Z");
  it("is active with no expiry or a future one", () => {
    expect(isMembershipActive({ accessExpiresAt: null }, now)).toBe(true);
    expect(isMembershipActive({ accessExpiresAt: new Date("2026-12-18T00:00:00Z") }, now)).toBe(true);
  });
  it("is inactive at and after the expiry", () => {
    expect(isMembershipActive({ accessExpiresAt: now }, now)).toBe(false);
    expect(isMembershipActive({ accessExpiresAt: new Date("2026-12-01T00:00:00Z") }, now)).toBe(false);
  });
});
