import { AgentOutputError, dbRunLogger, generate, remediateAgent, SecretInPromptError, type ModelProvider, type RemediationProposal, type Tier } from "@assay/ai";
import { appJwt, branchHead, GitHubConfig, installationToken, readFile, readModule, scanTerraform, searchTerraform, type Fetch, type GitHubFile } from "@assay/connectors";
import { AWS_TESTS, GITHUB_TESTS } from "@assay/controls";
import { DEFINING_RESOURCE, loadTemplate, remediationTarget, renderTemplate, templateVars, TemplateError } from "@assay/controls/remediations";
import { evidence, findings, integrations, notifyEvent, remediations, withTenant, type RemediationChange, type RemediationCheckResult } from "@assay/db";
import type { ObjectStorage } from "@assay/ledger";
import { DEFAULT_IAC_FOLDERS, pathAllowed, runGuardrails, type FileChange } from "@assay/remediation";
import { checkTerraform, type TerraformOptions, type TerraformResult } from "@assay/remediation/terraform";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import type { GitHubAppKey } from "./github-sync";

export type RemediateDeps = {
  storage: ObjectStorage;
  models: ((tier: Tier) => ModelProvider) | null;
  github: GitHubAppKey | null;
  fetch?: Fetch;
  terraform?: TerraformOptions;
  /** Tests swap the Terraform sandbox; the worker uses checkTerraform with `terraform`. */
  checkTerraform?: (files: { path: string; content: string }[], changed: string[]) => Promise<TerraformResult>;
  now?: () => Date;
};
export type RemediateJob = { orgId: string; findingId: string; requestedBy: string };
export type RemediateResult = { status: "proposed" | "needs_human"; reason?: string } | { skipped: string };

const TESTS = [...AWS_TESTS, ...GITHUB_TESTS];
const MAX_FILES = 5;
const EvidencePayload = z.object({ results: z.array(z.object({ resourceRef: z.string(), observed: z.record(z.string(), z.unknown()) })) });

/** Why we stopped, in words for the engineer who asked. */
class NeedsHuman extends Error {}

type Located = { integrationId: string; repository: string; branch: string; sha: string; folders: string[]; files: GitHubFile[]; module: GitHubFile[] };

/**
 * agent.remediate (docs/tdd.md T11): find the Terraform that defines the failing resource, have the
 * agent place the reviewed template, run the guardrails and Terraform's checks with one repair
 * round, and store a proposal for a human, or the reason it needs one. Nothing is written to
 * GitHub here: only a person's approval opens a pull request.
 */
export async function remediateFinding(deps: RemediateDeps, job: RemediateJob): Promise<RemediateResult> {
  const loaded = await withTenant(job.orgId, async (tx) => {
    const [request] = await tx
      .select()
      .from(remediations)
      .where(and(eq(remediations.findingId, job.findingId), eq(remediations.status, "requested")))
      .orderBy(desc(remediations.createdAt))
      .limit(1);
    const [finding] = await tx.select().from(findings).where(eq(findings.id, job.findingId));
    if (!request || !finding) return null;
    const [record] = await tx.select({ payloadKey: evidence.payloadKey }).from(evidence).where(eq(evidence.testRunId, finding.lastSeenRun));
    const github = await tx.select().from(integrations).where(and(eq(integrations.kind, "github"), eq(integrations.status, "active")));
    return { request, finding, payloadKey: record?.payloadKey ?? null, github };
  });
  if (!loaded) return { skipped: "no open request" };
  const { request, finding } = loaded;

  try {
    const test = TESTS.find((t) => t.id === finding.testId);
    const template = await loadTemplate(finding.testId).catch(() => null);
    if (!test || !template) throw new NeedsHuman(`Assay has no reviewed fix for ${finding.testId}.`);
    if (!deps.models) throw new NeedsHuman("No model is configured on this worker, so Assay can't draft fixes yet.");
    if (!deps.github || loaded.github.length === 0) throw new NeedsHuman("Connect GitHub so Assay can find the Terraform that defines this resource.");

    const observed = await readObserved(deps.storage, loaded.payloadKey, finding.resourceRef);
    let rendered: string;
    try {
      rendered = renderTemplate(template, templateVars(finding.resourceRef, observed));
    } catch (error) {
      if (error instanceof TemplateError) throw new NeedsHuman(`The fix template needs a value the evidence doesn't have (${error.message}).`);
      throw error;
    }

    const target = remediationTarget(finding.resourceRef);
    const located = await locate(deps, deps.github, loaded.github, finding.testId, target);
    let terraform: TerraformResult | null = null;
    let changes: FileChange[] = [];
    let changedLines = 0;
    const check = async (_input: unknown, out: RemediationProposal): Promise<string[]> => {
      const g = runGuardrails(located.files, out.edits, located.folders, target);
      if (!g.ok) return [g.reason];
      changes = g.changes;
      changedLines = g.changedLines;
      const byPath = new Map(located.module.map((f) => [f.path, f.content]));
      for (const c of g.changes) byPath.set(c.path, c.after);
      const runTerraform = deps.checkTerraform ?? ((files, changed) => checkTerraform(files, changed, deps.terraform));
      terraform = await runTerraform(
        [...byPath].map(([path, content]) => ({ path, content })),
        g.changes.map((c) => c.path),
      );
      return terraform.status === "checked" ? terraform.checks.filter((c) => c.status === "fail").map((c) => `terraform ${c.name} failed: ${c.detail}`) : [];
    };

    let proposal: RemediationProposal;
    try {
      proposal = await generate(
        remediateAgent(check),
        { test: { id: test.id, title: test.title }, result: { observed }, template: rendered, files: located.files.map((f) => ({ path: f.path, content: f.content })) },
        { orgId: job.orgId, providerFor: deps.models, log: dbRunLogger(job.orgId) },
      );
    } catch (error) {
      if (error instanceof AgentOutputError) throw new NeedsHuman(`Assay couldn't draft a fix that passes its checks: ${error.problems.slice(0, 2).join("; ")}`);
      if (error instanceof SecretInPromptError) throw new NeedsHuman(`A file Assay read looks like it holds ${error.kind}, so it wasn't sent to the model.`);
      throw error;
    }
    if (proposal.status === "needs_human") throw new NeedsHuman(proposal.reason);

    const tf = terraform as TerraformResult | null;
    const checks: RemediationCheckResult[] = [
      { name: "guardrails", status: "pass", detail: `${changedLines} changed lines; exact match, allowed folders and the IAM diff all passed.` },
      ...(tf?.status === "checked" ? tf.checks : []),
    ];
    const blobs = new Map(located.files.map((f) => [f.path, f.sha]));
    const stored: RemediationChange[] = changes.map((c) => ({ ...c, blobSha: c.created ? null : (blobs.get(c.path) ?? null) }));
    // A fix nobody could check with Terraform is still shown, but a person decides what happens next.
    const unchecked = tf?.status === "unavailable" ? tf.reason : null;
    await save(job, request.id, {
      status: unchecked ? "needs_human" : "proposed",
      reason: unchecked,
      integrationId: located.integrationId,
      repository: located.repository,
      baseBranch: located.branch,
      baseSha: located.sha,
      changes: stored,
      checks,
      prTitle: proposal.pr_title,
      prBody: proposal.pr_body,
      risk: proposal.risk,
    });
    return unchecked ? { status: "needs_human", reason: unchecked } : { status: "proposed" };
  } catch (error) {
    if (!(error instanceof NeedsHuman)) throw error;
    await save(job, request.id, { status: "needs_human", reason: error.message });
    return { status: "needs_human", reason: error.message };
  }
}

/** After the last retry: the engineer sees the failure instead of a request that drafts forever. */
export async function giveUp(job: RemediateJob, message: string): Promise<void> {
  const [request] = await withTenant(job.orgId, (tx) =>
    tx.select({ id: remediations.id }).from(remediations).where(and(eq(remediations.findingId, job.findingId), eq(remediations.status, "requested"))).orderBy(desc(remediations.createdAt)).limit(1),
  );
  if (request) await save(job, request.id, { status: "needs_human", reason: `Drafting failed twice (${message}). Ask again later.` });
}

async function save(job: RemediateJob, id: string, values: Partial<typeof remediations.$inferInsert>): Promise<void> {
  await withTenant(job.orgId, async (tx) => {
    // Only a request still waiting is filled in: a discard that raced the agent wins.
    const updated = await tx.update(remediations).set(values).where(and(eq(remediations.id, id), eq(remediations.status, "requested"))).returning({ id: remediations.id });
    if (updated.length > 0 && values.status === "proposed") await tx.update(findings).set({ status: "fix_proposed" }).where(and(eq(findings.id, job.findingId), eq(findings.status, "open")));
    if (updated.length > 0) await notifyEvent(tx, { orgId: job.orgId, type: "remediation.updated", ids: [id] });
    if (values.status === "proposed") await notifyEvent(tx, { orgId: job.orgId, type: "finding.changed", ids: [job.findingId] });
  });
}

async function readObserved(storage: ObjectStorage, payloadKey: string | null, resourceRef: string): Promise<Record<string, unknown>> {
  if (!payloadKey) return {};
  const bytes = await storage.get(payloadKey);
  if (!bytes) return {};
  const payload = EvidencePayload.safeParse(JSON.parse(Buffer.from(bytes).toString("utf8")));
  return (payload.success ? payload.data.results.find((r) => r.resourceRef === resourceRef)?.observed : undefined) ?? {};
}

/** Code search across each connected GitHub account, then up to 5 files from the best repository. */
async function locate(deps: RemediateDeps, key: GitHubAppKey, github: (typeof integrations.$inferSelect)[], testId: string, target: string | null): Promise<Located> {
  const fetchFn = deps.fetch ?? fetch;
  const now = deps.now?.() ?? new Date();
  const kind = DEFINING_RESOURCE[testId];
  if (!kind) throw new NeedsHuman(`Assay doesn't know which Terraform resource defines ${testId}.`);
  const outside: string[] = [];
  for (const integration of github) {
    const config = GitHubConfig.parse(integration.config);
    const token = await installationToken(fetchFn, appJwt(key.appId, key.privateKey, now), Number(integration.externalRef));
    const foldersOf = (repo: string) => config.iacFolders?.[repo.toLowerCase()] ?? [...DEFAULT_IAC_FOLDERS];
    let hits = await searchTerraform(fetchFn, token, { account: { login: config.accountLogin, type: config.accountType }, terms: target ? [target, kind] : [kind] });
    // Code search only covers GitHub's legacy index; when it has nothing, read the allowed folders.
    if (hits.length === 0) {
      const needles = target ? [`"${target}"`, kind] : [`resource "${kind}"`];
      hits = await scanTerraform(fetchFn, token, { needles, allowed: (repo, path) => pathAllowed(path, foldersOf(repo)) });
    }
    const allowed = hits.filter((h) => pathAllowed(h.path, foldersOf(h.repository)));
    outside.push(...hits.filter((h) => !allowed.includes(h)).map((h) => `${h.repository}/${h.path}`));
    const repository = allowed[0]?.repository;
    if (!repository) continue;

    const head = await branchHead(fetchFn, token, repository);
    const paths = [...new Set(allowed.filter((h) => h.repository === repository).map((h) => h.path))].slice(0, MAX_FILES);
    const files = (await Promise.all(paths.map((p) => readFile(fetchFn, token, repository, p, head.sha)))).filter((f): f is GitHubFile => f !== null);
    if (files.length === 0) continue;
    const dirs = [...new Set(files.map((f) => (f.path.includes("/") ? f.path.slice(0, f.path.lastIndexOf("/")) : "")))];
    const module = new Map<string, GitHubFile>();
    for (const dir of dirs) for (const f of await readModule(fetchFn, token, repository, dir, head.sha)) module.set(f.path, f);
    for (const f of files) module.set(f.path, f);
    return { integrationId: integration.id, repository, branch: head.branch, sha: head.sha, folders: foldersOf(repository), files, module: [...module.values()] };
  }
  const what = target ? `"${target}" (${kind})` : `a ${kind}`;
  if (outside.length > 0) throw new NeedsHuman(`The Terraform that defines ${what} is in ${outside.slice(0, 2).join(", ")}, outside the folders Assay may change. Add its folder in the GitHub integration's settings.`);
  throw new NeedsHuman(`No Terraform in your connected GitHub accounts defines ${what}.`);
}
