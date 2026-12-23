import { POLICIES, PolicyCitation, PolicySection, policyByKey, type PolicyTemplate } from "@assay/ai/policies";
import { documents, integrations, memberships, orgProfiles, policyAcceptances, users, withTenant, type DocumentStatus } from "@assay/db";
import { and, desc, eq, inArray, ne } from "drizzle-orm";
import { z } from "zod";

export type PolicyStatus = DocumentStatus | "not_drafted";

export type PolicyRow = {
  key: string;
  title: string;
  purpose: string;
  criteria: string[];
  /** The latest version's status, or not_drafted. */
  status: PolicyStatus;
  latestVersion: number | null;
  approvedVersion: number | null;
  updatedAt: string | null;
};

export type PolicyVersion = {
  id: string;
  version: number;
  status: DocumentStatus;
  author: "agent" | "human";
  createdAt: string;
  createdBy: string | null;
  approvedAt: string | null;
  approvedBy: string | null;
};

export type PolicyDocument = PolicyVersion & {
  sections: PolicySection[];
  citations: PolicyCitation[];
  openQuestions: string[];
  error: string | null;
};

export type PolicyDetail = {
  template: PolicyTemplate;
  versions: PolicyVersion[];
  /** The version asked for, or the latest. Null before the first draft. */
  current: PolicyDocument | null;
  approvedVersion: number | null;
};

const iso = (d: Date | null) => (d ? d.toISOString() : null);
// Stored jsonb is checked on the way out too: a bad row shows as empty rather than breaking the page.
const parseList = <T>(schema: z.ZodType<T>, value: unknown): T[] => z.array(schema).catch([]).parse(value);

/** The 12 standard policies with where each stands. */
export async function listPolicies(orgId: string): Promise<PolicyRow[]> {
  const rows = await withTenant(orgId, (tx) =>
    tx
      .select({ key: documents.policyKey, version: documents.version, status: documents.status, createdAt: documents.createdAt, approvedAt: documents.approvedAt })
      .from(documents)
      .where(eq(documents.kind, "policy"))
      .orderBy(desc(documents.version)),
  );
  return POLICIES.map((p) => {
    const mine = rows.filter((r) => r.key === p.key);
    const latest = mine[0];
    const approved = mine.find((r) => r.status === "approved");
    return {
      key: p.key,
      title: p.title,
      purpose: p.purpose,
      criteria: p.criteria,
      status: latest?.status ?? "not_drafted",
      latestVersion: latest?.version ?? null,
      approvedVersion: approved?.version ?? null,
      updatedAt: iso(latest ? (latest.approvedAt ?? latest.createdAt) : null),
    };
  });
}

/** One policy: its version history and one version in full (the latest unless `version` is given). */
export async function getPolicy(orgId: string, key: string, version?: number): Promise<PolicyDetail | null> {
  const template = policyByKey(key);
  if (!template) return null;
  return withTenant(orgId, async (tx) => {
    const rows = await tx.select().from(documents).where(and(eq(documents.kind, "policy"), eq(documents.policyKey, key))).orderBy(desc(documents.version));
    const ids = [...new Set(rows.flatMap((r) => [r.createdBy, r.approvedBy]).filter((id): id is string => id !== null))];
    const people = new Map(ids.length ? (await tx.select({ id: users.id, email: users.email }).from(users).where(inArray(users.id, ids))).map((u) => [u.id, u.email]) : []);
    const head = (r: (typeof rows)[number]): PolicyVersion => ({
      id: r.id,
      version: r.version,
      status: r.status,
      author: r.author,
      createdAt: r.createdAt.toISOString(),
      createdBy: r.createdBy ? (people.get(r.createdBy) ?? null) : null,
      approvedAt: iso(r.approvedAt),
      approvedBy: r.approvedBy ? (people.get(r.approvedBy) ?? null) : null,
    });
    const chosen = version === undefined ? rows[0] : rows.find((r) => r.version === version);
    if (version !== undefined && !chosen) return null;
    return {
      template,
      versions: rows.map(head),
      approvedVersion: rows.find((r) => r.status === "approved")?.version ?? null,
      current: chosen
        ? { ...head(chosen), sections: parseList(PolicySection, chosen.sections), citations: parseList(PolicyCitation, chosen.citations), openQuestions: parseList(z.string(), chosen.openQuestions), error: chosen.error }
        : null,
    };
  });
}

/** Where acceptance of one approved policy stands. `people` is everyone on staff: auditors aren't. */
export type PolicyAcceptance = { version: number; accepted: number; people: number; mineAt: string | null };

/** Acceptance of each policy in force, by policy key. Someone who left no longer counts. */
export async function getPolicyAcceptance(orgId: string, userId: string): Promise<Record<string, PolicyAcceptance>> {
  return withTenant(orgId, async (tx) => {
    const current = await tx
      .selectDistinctOn([documents.policyKey], { id: documents.id, key: documents.policyKey, version: documents.version })
      .from(documents)
      .where(and(eq(documents.kind, "policy"), eq(documents.status, "approved")))
      .orderBy(documents.policyKey, desc(documents.version));
    const people = await tx.select({ id: memberships.userId }).from(memberships).where(and(eq(memberships.orgId, orgId), ne(memberships.role, "auditor")));
    const staff = new Set(people.map((p) => p.id));
    const rows = await tx.select().from(policyAcceptances);
    return Object.fromEntries(
      current.map((d) => {
        const mine = rows.filter((r) => r.documentId === d.id && staff.has(r.userId));
        return [d.key ?? "", { version: d.version, accepted: mine.length, people: staff.size, mineAt: iso(mine.find((r) => r.userId === userId)?.acceptedAt ?? null) }];
      }),
    );
  });
}

const STACK_OF = { aws: "AWS", github: "GitHub", google: "Google Workspace" } as const;

export type CompanyProfile = {
  headcount: number | null;
  stack: string[];
  /** From connected integrations, to prefill an empty stack. */
  suggestedStack: string[];
  updatedAt: string | null;
};

export async function getProfile(orgId: string): Promise<CompanyProfile> {
  return withTenant(orgId, async (tx) => {
    const [profile] = await tx.select().from(orgProfiles);
    const connected = await tx.selectDistinct({ kind: integrations.kind }).from(integrations).where(ne(integrations.status, "revoked"));
    return {
      headcount: profile?.headcount ?? null,
      stack: parseList(z.string(), profile?.stack),
      suggestedStack: (["aws", "github", "google"] as const).filter((k) => connected.some((c) => c.kind === k)).map((k) => STACK_OF[k]),
      updatedAt: iso(profile?.updatedAt ?? null),
    };
  });
}
