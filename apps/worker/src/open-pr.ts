import { writeAudit } from "@assay/auth";
import { appJwt, GitHubError, installationToken, openFixPullRequest, StaleFileError, type Fetch } from "@assay/connectors";
import { findings, integrations, notifyEvent, remediations, withTenant } from "@assay/db";
import { and, eq } from "drizzle-orm";
import type { GitHubAppKey } from "./github-sync";

export type OpenPrDeps = { github: GitHubAppKey | null; fetch?: Fetch; now?: () => Date };
export type OpenPrJob = { orgId: string; remediationId: string };
export type OpenPrResult = { opened: string } | { stale: string } | { skipped: string };

/** assay/fix-<test>-<short id>: our own namespace, so a retry can tell its branch apart. */
export const fixBranch = (testId: string, remediationId: string) => `assay/fix-${testId.toLowerCase()}-${remediationId.replace(/-/g, "").slice(-8)}`;

/**
 * remediation.open-pr: a person approved this fix; open its pull request through the GitHub App.
 * Only an approved fix without a PR is acted on. If a file moved on since the draft, nothing is
 * written and the fix goes back to a person, because the diff they approved is no longer the diff.
 */
export async function openPullRequest(deps: OpenPrDeps, job: OpenPrJob): Promise<OpenPrResult> {
  if (!deps.github) throw new Error("The GitHub App isn't configured on this worker (GITHUB_APP_ID, GITHUB_APP_PRIVATE_KEY).");
  const loaded = await withTenant(job.orgId, async (tx) => {
    const [fix] = await tx.select().from(remediations).where(eq(remediations.id, job.remediationId));
    if (!fix || fix.status !== "approved" || fix.prUrl || !fix.integrationId || !fix.repository || !fix.baseBranch || !fix.changes || !fix.prTitle || !fix.prBody) return null;
    const [finding] = await tx.select({ testId: findings.testId }).from(findings).where(eq(findings.id, fix.findingId));
    const [integration] = await tx.select().from(integrations).where(and(eq(integrations.id, fix.integrationId), eq(integrations.status, "active")));
    return finding ? { fix, testId: finding.testId, integration: integration ?? null } : null;
  });
  if (!loaded) return { skipped: "not an approved fix waiting for its pull request" };
  const { fix, testId, integration } = loaded;
  const branch = fixBranch(testId, fix.id);
  if (!integration) {
    await sendBack(job, fix.findingId, "The GitHub connection this fix was drafted against is gone. Reconnect GitHub and ask for a new fix.");
    return { stale: "integration gone" };
  }

  const fetchFn = deps.fetch ?? fetch;
  const token = await installationToken(fetchFn, appJwt(deps.github.appId, deps.github.privateKey, deps.now?.() ?? new Date()), Number(integration.externalRef));
  try {
    const pr = await openFixPullRequest(fetchFn, token, {
      repository: fix.repository ?? "",
      base: fix.baseBranch ?? "",
      branch,
      title: fix.prTitle ?? "",
      body: fix.prBody ?? "",
      files: (fix.changes ?? []).map((c) => ({ path: c.path, after: c.after, created: c.created, blobSha: c.blobSha })),
    });
    await withTenant(job.orgId, async (tx) => {
      await tx.update(remediations).set({ branch, prNumber: pr.number, prUrl: pr.url }).where(and(eq(remediations.id, fix.id), eq(remediations.status, "approved")));
      await writeAudit(tx, { orgId: job.orgId, actorUserId: fix.approvedBy, action: "remediation.pr_opened", targetType: "remediation", targetId: fix.id, details: { repository: fix.repository, branch, number: pr.number, url: pr.url } });
      await notifyEvent(tx, { orgId: job.orgId, type: "remediation.updated", ids: [fix.id] });
    });
    return { opened: pr.url };
  } catch (error) {
    if (error instanceof StaleFileError) {
      await sendBack(job, fix.findingId, `${error.message} Nothing was pushed; ask for a new fix.`);
      return { stale: error.path };
    }
    // Retrying won't change GitHub's mind: say what to fix instead of failing quietly.
    if (error instanceof GitHubError && (error.status === 403 || error.status === 404)) {
      await sendBack(job, fix.findingId, `GitHub refused to open the pull request (${error.status}). The Assay app needs Contents and Pull requests write on ${fix.repository ?? "the repository"}; accept its new permissions on GitHub, then ask for the fix again.`);
      return { stale: `github ${error.status}` };
    }
    throw error;
  }
}

async function sendBack(job: OpenPrJob, findingId: string, reason: string): Promise<void> {
  await withTenant(job.orgId, async (tx) => {
    await tx.update(remediations).set({ status: "needs_human", reason }).where(and(eq(remediations.id, job.remediationId), eq(remediations.status, "approved")));
    await tx.update(findings).set({ status: "open" }).where(and(eq(findings.id, findingId), eq(findings.status, "fix_proposed")));
    await notifyEvent(tx, { orgId: job.orgId, type: "remediation.updated", ids: [job.remediationId] });
    await notifyEvent(tx, { orgId: job.orgId, type: "finding.changed", ids: [findingId] });
  });
}
