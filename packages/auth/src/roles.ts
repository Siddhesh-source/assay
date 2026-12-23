// The single permission map (TDD "API design": roles column). Pure: safe to import anywhere.

export const ROLES = ["owner", "admin", "engineer", "auditor"] as const;
export type Role = (typeof ROLES)[number];

/** Every action in the product. `mutates` marks writes; auditors never get one. */
export const ACTIONS = {
  "org:read": { mutates: false },
  "org:update": { mutates: true },
  "org:delete": { mutates: true },
  "member:read": { mutates: false },
  "member:invite": { mutates: true },
  "member:change-role": { mutates: true },
  "member:remove": { mutates: true },
  "integration:read": { mutates: false },
  "integration:create": { mutates: true },
  "integration:verify": { mutates: true },
  "integration:sync": { mutates: true },
  "control:read": { mutates: false },
  "finding:read": { mutates: false },
  "remediation:create": { mutates: true },
  "remediation:approve": { mutates: true },
  "risk:accept": { mutates: true },
  "evidence:read": { mutates: false },
  "ledger:verify": { mutates: false },
  "document:read": { mutates: false },
  "document:create": { mutates: true },
  "document:approve": { mutates: true },
  /** Everyone on staff accepts the policies they work under; auditors aren't staff. */
  "policy:accept": { mutates: true },
  "audit-log:read": { mutates: false },
} as const satisfies Record<string, { mutates: boolean }>;

export type Action = keyof typeof ACTIONS;
export const ALL_ACTIONS = Object.keys(ACTIONS) as Action[];

const READ: Action[] = [
  "org:read",
  "member:read",
  "integration:read",
  "control:read",
  "finding:read",
  "evidence:read",
  "document:read",
];

const GRANTS: Record<Role, ReadonlySet<Action>> = {
  owner: new Set(ALL_ACTIONS),
  admin: new Set(ALL_ACTIONS.filter((a) => !["org:delete", "risk:accept", "ledger:verify"].includes(a))),
  engineer: new Set<Action>([...READ, "integration:sync", "remediation:create", "remediation:approve", "policy:accept"]),
  auditor: new Set<Action>([...READ, "ledger:verify", "audit-log:read"]),
};

export function can(role: Role, action: Action): boolean {
  return GRANTS[role].has(action);
}

/** Who may hand out which role. Only owners create owners. */
export function canAssignRole(actor: Role, target: Role): boolean {
  if (actor === "owner") return true;
  if (actor === "admin") return target !== "owner";
  return false;
}

/** Admins cannot change or remove owners. */
export function canManageMember(actor: Role, targetCurrentRole: Role): boolean {
  if (actor === "owner") return true;
  if (actor === "admin") return targetCurrentRole !== "owner";
  return false;
}

export function isRole(value: unknown): value is Role {
  return typeof value === "string" && (ROLES as readonly string[]).includes(value);
}

/** A membership past its access_expires_at grants nothing (expired auditors). */
export function isMembershipActive(m: { accessExpiresAt: Date | null }, now: Date = new Date()): boolean {
  return m.accessExpiresAt === null || m.accessExpiresAt.getTime() > now.getTime();
}

export const AUDITOR_MAX_ACCESS_DAYS = 180;
