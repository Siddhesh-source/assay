import { createHmac, timingSafeEqual } from "node:crypto";
import { AppError, can, writeAudit, type Actor } from "@assay/auth";
import { findIntegrationsByRef, integrations, newId, withTenant } from "@assay/db";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { Fetch } from "./client";
import { exchangeUserCode, userInstallations, type UserInstallation } from "./oauth";

/** integrations.config for GitHub: who the app is installed on. No token: we mint one per sync. */
export const GitHubConfig = z.object({
  accountLogin: z.string(),
  accountType: z.enum(["Organization", "User"]),
  /** Per repository (owner/name): the folders a drafted fix may change. Unset means the defaults. */
  iacFolders: z.record(z.string(), z.array(z.string().max(200)).max(20)).optional(),
});
export type GitHubConfig = z.infer<typeof GitHubConfig>;

export const MAX_IAC_REPOS = 50;
const REPO = /^[\w.-]+\/[\w.-]+$/;
/** A folder inside the repository: relative, no "..", no leading slash. "" is the repository root. */
const Folder = z
  .string()
  .max(200)
  .transform((f) => f.trim().replace(/^\.?\/+|\/+$/g, ""))
  .refine((f) => !f.split("/").some((part) => part === ".." || part === "."), "Folders can't contain . or .. segments.");
export const IacFolders = z
  .record(z.string(), z.array(Folder).min(1, "List at least one folder, or leave the repository out.").max(20))
  .refine((r) => Object.keys(r).every((repo) => REPO.test(repo)), "Use owner/repository.")
  .refine((r) => Object.keys(r).length <= MAX_IAC_REPOS, `At most ${MAX_IAC_REPOS} repositories.`);

/**
 * Replaces the per-repository folders a drafted fix may change (the guardrails' path allowlist).
 * A repository left out uses the defaults. Owners and admins only; audited.
 */
export async function setIacFolders(input: { actor: Actor; orgId: string; integrationId: string; folders: Record<string, string[]> }): Promise<{ repositories: number }> {
  if (!can(input.actor.role, "integration:create")) throw new AppError("forbidden", "You can't change integrations here.");
  const parsed = IacFolders.safeParse(input.folders);
  if (!parsed.success) throw new AppError("invalid_input", parsed.error.issues[0]?.message ?? "Those folders aren't valid.");
  const folders = Object.fromEntries(Object.entries(parsed.data).map(([repo, list]) => [repo.toLowerCase(), [...new Set(list)]]));
  return withTenant(input.orgId, async (tx) => {
    const [row] = await tx
      .select()
      .from(integrations)
      .where(and(eq(integrations.id, input.integrationId), eq(integrations.kind, "github")));
    if (!row) throw new AppError("not_found", "That GitHub integration doesn't exist.");
    const config: GitHubConfig = { ...GitHubConfig.parse(row.config), iacFolders: folders };
    await tx.update(integrations).set({ config }).where(eq(integrations.id, row.id));
    await writeAudit(tx, { orgId: input.orgId, actorUserId: input.actor.userId, action: "integration.iac_folders_updated", targetType: "integration", targetId: row.id, details: { folders } });
    return { repositories: Object.keys(folders).length };
  });
}

/**
 * Links an installation the signed-in user can access to the org. An installation belongs to at most
 * one Assay org; installing again (or after an uninstall) reactivates the same row.
 */
export async function registerGitHubInstallation(input: { actor: Actor; orgId: string; installation: UserInstallation }): Promise<{ integrationId: string }> {
  if (!can(input.actor.role, "integration:create")) throw new AppError("forbidden", "You can't connect integrations here.");
  const ref = String(input.installation.id);
  const elsewhere = (await findIntegrationsByRef("github", ref)).filter((m) => m.orgId !== input.orgId);
  if (elsewhere.length > 0) throw new AppError("integration_claimed", "This GitHub installation is already connected to another Assay organisation.");

  const config: GitHubConfig = { accountLogin: input.installation.account.login, accountType: input.installation.account.type };
  return withTenant(input.orgId, async (tx) => {
    const [row] = await tx
      .insert(integrations)
      .values({ id: newId(), orgId: input.orgId, kind: "github", externalRef: ref, status: "active", config })
      // Reinstalling refreshes who it's installed on and keeps the org's settings (fix folders).
      .onConflictDoUpdate({ target: [integrations.orgId, integrations.kind, integrations.externalRef], set: { status: "active", config: sql`${integrations.config} || ${JSON.stringify(config)}::jsonb` } })
      .returning({ id: integrations.id });
    if (!row) throw new Error("upsert returned no row");
    await writeAudit(tx, {
      orgId: input.orgId,
      actorUserId: input.actor.userId,
      action: "integration.registered",
      targetType: "integration",
      targetId: row.id,
      details: { kind: "github", installationId: ref, account: config.accountLogin },
    });
    return { integrationId: row.id };
  });
}

/**
 * The install callback: GitHub's installation_id is only trusted if the signed-in user's own token
 * lists it, so nobody can link an installation they can't see.
 */
export async function completeGitHubInstall(input: {
  fetch: Fetch;
  app: { clientId: string; clientSecret: string };
  code: string;
  installationId: number;
  actor: Actor;
  orgId: string;
}): Promise<{ integrationId: string; account: string }> {
  if (!can(input.actor.role, "integration:create")) throw new AppError("forbidden", "You can't connect integrations here.");
  const token = await exchangeUserCode(input.fetch, { ...input.app, code: input.code });
  const installation = (await userInstallations(input.fetch, token)).find((i) => i.id === input.installationId);
  if (!installation) throw new AppError("forbidden", "Your GitHub account can't access that installation.");
  const { integrationId } = await registerGitHubInstallation({ actor: input.actor, orgId: input.orgId, installation });
  return { integrationId, account: installation.account.login };
}

/** The app was uninstalled or suspended on GitHub: stop syncing. GitHub is the actor. */
export async function revokeGitHubInstallation(installationId: number, reason: string): Promise<number> {
  const matches = await findIntegrationsByRef("github", String(installationId));
  for (const m of matches.filter((x) => x.status !== "revoked")) {
    await withTenant(m.orgId, async (tx) => {
      await tx.update(integrations).set({ status: "revoked" }).where(and(eq(integrations.id, m.integrationId), eq(integrations.kind, "github")));
      await writeAudit(tx, { orgId: m.orgId, actorUserId: null, action: "integration.revoked", targetType: "integration", targetId: m.integrationId, details: { kind: "github", reason } });
    });
  }
  return matches.length;
}

/** X-Hub-Signature-256 over the raw body, compared in constant time. */
export function verifyWebhookSignature(secret: string, rawBody: string, header: string | null): boolean {
  const given = Buffer.from(header?.replace(/^sha256=/, "") ?? "", "hex");
  const expected = createHmac("sha256", secret).update(rawBody).digest();
  return given.length === expected.length && timingSafeEqual(given, expected);
}

const Event = z.object({
  action: z.string().optional(),
  installation: z.object({ id: z.number().int() }).optional(),
  repository: z.object({ full_name: z.string() }).optional(),
  pull_request: z.object({ merged: z.boolean().optional(), html_url: z.string().optional(), head: z.object({ ref: z.string() }).optional() }).optional(),
});

/** Events that change what our tests see; a webhook only ever leads to a re-sync or a revoke. */
const RESYNC = new Set(["installation_repositories", "repository", "branch_protection_rule", "repository_ruleset", "member", "organization"]);

/** One of our fix branches merged: the fix is recorded as merged and its finding's source re-synced. */
export type MergedFix = { repository: string; branch: string; url: string };
export type WebhookAction =
  | { kind: "revoke"; installationId: number; reason: string }
  | { kind: "resync"; installationId: number; mergedFix?: MergedFix }
  | { kind: "ignore" };

export function webhookAction(event: string | null, payload: unknown): WebhookAction {
  const parsed = Event.safeParse(payload);
  const id = parsed.success ? parsed.data.installation?.id : undefined;
  if (!event || id === undefined || !parsed.success) return { kind: "ignore" };
  if (event === "installation" && (parsed.data.action === "deleted" || parsed.data.action === "suspend")) return { kind: "revoke", installationId: id, reason: `installation.${parsed.data.action}` };
  if (RESYNC.has(event)) return { kind: "resync", installationId: id };
  if (event === "pull_request" && parsed.data.action === "closed" && parsed.data.pull_request?.merged) {
    const pr = parsed.data.pull_request;
    const branch = pr.head?.ref;
    const repository = parsed.data.repository?.full_name;
    if (branch?.startsWith("assay/fix-") && repository) return { kind: "resync", installationId: id, mergedFix: { repository, branch, url: pr.html_url ?? "" } };
    return { kind: "resync", installationId: id };
  }
  return { kind: "ignore" };
}
