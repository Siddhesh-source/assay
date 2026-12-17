import { z } from "zod";
import { gh, paginate, type Fetch } from "./client";

// Read-only lookups for the remediation agent (docs/tdd.md T11 "Locate resource"): code search for
// the resource, then the candidate files and the rest of their Terraform module.

const MAX_FILE_BYTES = 100_000;
const MAX_MODULE_FILES = 30;
/** Bounds for the scan: repositories walked, and .tf files opened, per call. */
export const MAX_SCAN_REPOS = 30;
export const MAX_SCAN_FILES = 60;

export type CodeHit = { repository: string; path: string };
export type RepoFile = { path: string; content: string; sha: string };

const SearchBody = z.object({ items: z.array(z.object({ path: z.string(), repository: z.object({ full_name: z.string() }) })) });

/** Terraform files in the installation's account that mention every term, best match first. */
export async function searchTerraform(fetchFn: Fetch, token: string, input: { account: { login: string; type: "Organization" | "User" }; terms: string[] }): Promise<CodeHit[]> {
  // Names with - or . are split by code search unless quoted; resource types (aws_s3_bucket) aren't.
  const quoted = input.terms.map((t) => (/^\w+$/.test(t) ? t : `"${t.replace(/"/g, "")}"`));
  const q = [...quoted, "language:HCL", `${input.account.type === "Organization" ? "org" : "user"}:${input.account.login}`].join(" ");
  const res = await gh(fetchFn, token, `/search/code?q=${encodeURIComponent(q)}&per_page=20`);
  return SearchBody.parse(res.body).items.map((i) => ({ repository: i.repository.full_name, path: i.path }));
}

/** The default branch and the commit it points at now. */
export async function branchHead(fetchFn: Fetch, token: string, repository: string): Promise<{ branch: string; sha: string }> {
  const repo = z.object({ default_branch: z.string() }).parse((await gh(fetchFn, token, `/repos/${repository}`)).body);
  const commit = z.object({ sha: z.string() }).parse((await gh(fetchFn, token, `/repos/${repository}/commits/${encodeURIComponent(repo.default_branch)}`)).body);
  return { branch: repo.default_branch, sha: commit.sha };
}

const encodePath = (path: string) => path.split("/").map(encodeURIComponent).join("/");

/** One file at a commit, or null when it's missing, too big, or not text. */
export async function readFile(fetchFn: Fetch, token: string, repository: string, path: string, ref: string): Promise<RepoFile | null> {
  const res = await gh(fetchFn, token, `/repos/${repository}/contents/${encodePath(path)}?ref=${encodeURIComponent(ref)}`, { answers: [404] });
  if (res.status === 404) return null;
  const body = z.object({ type: z.string(), size: z.number(), sha: z.string(), encoding: z.string().optional(), content: z.string().optional() }).safeParse(res.body);
  if (!body.success || body.data.type !== "file" || body.data.size > MAX_FILE_BYTES || body.data.encoding !== "base64" || body.data.content === undefined) return null;
  const content = Buffer.from(body.data.content, "base64").toString("utf8");
  if (content.includes("\u0000")) return null;
  return { path, content, sha: body.data.sha };
}

/** The .tf and .tfvars files in one folder (the file's module), capped. */
export async function readModule(fetchFn: Fetch, token: string, repository: string, dir: string, ref: string): Promise<RepoFile[]> {
  const res = await gh(fetchFn, token, `/repos/${repository}/contents/${encodePath(dir)}?ref=${encodeURIComponent(ref)}`, { answers: [404] });
  const listing = z.array(z.object({ type: z.string(), path: z.string() })).safeParse(res.body);
  if (res.status === 404 || !listing.success) return [];
  const paths = listing.data.filter((e) => e.type === "file" && /\.(tf|tfvars)$/.test(e.path)).map((e) => e.path).slice(0, MAX_MODULE_FILES);
  const files = await Promise.all(paths.map((p) => readFile(fetchFn, token, repository, p, ref)));
  return files.filter((f): f is RepoFile => f !== null);
}

const InstallationRepos = z.object({ repositories: z.array(z.object({ full_name: z.string(), default_branch: z.string(), archived: z.boolean().optional() })) });
const Tree = z.object({ tree: z.array(z.object({ path: z.string(), type: z.string(), size: z.number().optional() })) });

/**
 * The fallback when code search has nothing: GitHub's REST search only covers repositories in its
 * legacy index, and many (often new or private ones) never are. Walks the installation's
 * repositories' default-branch trees and opens only .tf files the caller allows, keeping those that
 * contain every needle. Read-only and bounded (MAX_SCAN_REPOS, MAX_SCAN_FILES).
 */
export async function scanTerraform(fetchFn: Fetch, token: string, input: { needles: string[]; allowed: (repository: string, path: string) => boolean }): Promise<CodeHit[]> {
  const repos = await paginate(fetchFn, token, "/installation/repositories?per_page=100", (body) => InstallationRepos.parse(body).repositories);
  const hits: CodeHit[] = [];
  let opened = 0;
  for (const repo of repos.filter((r) => !r.archived).sort((a, b) => a.full_name.localeCompare(b.full_name)).slice(0, MAX_SCAN_REPOS)) {
    // 409: an empty repository has no tree.
    const res = await gh(fetchFn, token, `/repos/${repo.full_name}/git/trees/${encodeURIComponent(repo.default_branch)}?recursive=1`, { answers: [404, 409] });
    const tree = Tree.safeParse(res.body);
    if (res.status !== 200 || !tree.success) continue;
    const paths = tree.data.tree.filter((e) => e.type === "blob" && e.path.endsWith(".tf") && (e.size ?? 0) <= MAX_FILE_BYTES && input.allowed(repo.full_name, e.path)).map((e) => e.path);
    for (const path of paths) {
      if (opened >= MAX_SCAN_FILES) return hits;
      opened++;
      const file = await readFile(fetchFn, token, repo.full_name, path, repo.default_branch);
      if (file && input.needles.every((n) => file.content.includes(n))) hits.push({ repository: repo.full_name, path });
    }
  }
  return hits;
}
