import { z } from "zod";
import { gh, type Fetch } from "./client";
import { readFile } from "./code";

// The one write Assay makes to a customer system (CLAUDE.md): a branch and a pull request, through
// the GitHub App, after a person approved the fix. Callers check the approval; this module never
// merges, never touches the default branch, and refuses to overwrite a file that moved on.

export type PullRequestFile = { path: string; after: string; created: boolean; blobSha: string | null };
export type PullRequestPlan = { repository: string; base: string; branch: string; title: string; body: string; files: PullRequestFile[] };
export type OpenedPullRequest = { number: number; url: string };

/** A file changed on the default branch after the fix was drafted: the diff a person approved is stale. */
export class StaleFileError extends Error {
  constructor(readonly path: string) {
    super(`${path} changed on the default branch after this fix was drafted.`);
    this.name = "StaleFileError";
  }
}

const Pull = z.object({ number: z.number().int(), html_url: z.string() });
const encodePath = (path: string) => path.split("/").map(encodeURIComponent).join("/");

/**
 * Opens (or finds, on a retry) the pull request for an approved fix: branch off the default branch
 * head, one commit per changed file, then the PR. Safe to repeat: an existing branch, file content
 * or PR is reused rather than duplicated.
 */
export async function openFixPullRequest(fetchFn: Fetch, token: string, plan: PullRequestPlan): Promise<OpenedPullRequest> {
  if (!plan.branch.startsWith("assay/fix-")) throw new Error("Assay only writes to its own assay/fix-* branches.");
  const repo = `/repos/${plan.repository}`;
  const owner = plan.repository.split("/")[0] ?? "";

  const existing = await gh(fetchFn, token, `${repo}/pulls?head=${encodeURIComponent(`${owner}:${plan.branch}`)}&state=all&per_page=1`);
  const found = z.array(Pull).parse(existing.body)[0];
  if (found) return { number: found.number, url: found.html_url };

  const head = z.object({ object: z.object({ sha: z.string() }) }).parse((await gh(fetchFn, token, `${repo}/git/ref/heads/${encodePath(plan.base)}`)).body).object.sha;
  for (const file of plan.files) {
    const current = await readFile(fetchFn, token, plan.repository, file.path, head);
    const same = file.created ? current === null : current?.sha === file.blobSha;
    if (!same) throw new StaleFileError(file.path);
  }

  const created = await gh(fetchFn, token, `${repo}/git/refs`, { method: "POST", body: { ref: `refs/heads/${plan.branch}`, sha: head }, answers: [422] });
  if (created.status === 422) {
    // A retry after a partial run: the branch is ours (assay/fix-<test>-<id>), keep building on it.
    await gh(fetchFn, token, `${repo}/git/ref/heads/${encodePath(plan.branch)}`);
  }
  for (const file of plan.files) {
    const onBranch = await readFile(fetchFn, token, plan.repository, file.path, plan.branch);
    if (onBranch?.content === file.after) continue;
    await gh(fetchFn, token, `${repo}/contents/${encodePath(file.path)}`, {
      method: "PUT",
      body: { message: plan.title, content: Buffer.from(file.after, "utf8").toString("base64"), branch: plan.branch, ...(onBranch ? { sha: onBranch.sha } : {}) },
    });
  }
  const pr = Pull.parse((await gh(fetchFn, token, `${repo}/pulls`, { method: "POST", body: { title: plan.title, body: plan.body, head: plan.branch, base: plan.base } })).body);
  return { number: pr.number, url: pr.html_url };
}
