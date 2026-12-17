import { changedLineCount, MAX_DIFF_LINES } from "./diff";

// docs/tdd.md "Guardrails applied after the model, in code, before a human sees the diff".

export type Edit = { path: string; before: string; after: string };
export type RepoFile = { path: string; content: string };
export type FileChange = { path: string; before: string; after: string; created: boolean };

export type GuardrailRule = "no_edits" | "target" | "path" | "exact_match" | "size" | "iam";
export type GuardrailResult = { ok: true; changes: FileChange[]; changedLines: number } | { ok: false; rule: GuardrailRule; reason: string };

/** Folders a fix may touch when the repo has no setting; "" is the repository root (top level only). */
export const DEFAULT_IAC_FOLDERS = ["terraform", "infra", "iac", "deploy", ""] as const;
export const MAX_CHANGED_LINES = 60;
const MAX_EDITS = 10;

const fail = (rule: GuardrailRule, reason: string): GuardrailResult => ({ ok: false, rule, reason });

/** Normalises a folder setting: no leading or trailing slash. */
export const normaliseFolder = (folder: string) => folder.trim().replace(/^\/+|\/+$/g, "");

/** A repo-relative .tf or .tfvars path inside one of the allowlisted folders. */
export function pathAllowed(path: string, folders: readonly string[]): boolean {
  if (!/^[A-Za-z0-9._\-/]+$/.test(path) || path.startsWith("/") || path.split("/").some((p) => p === "" || p === "." || p === "..")) return false;
  if (!/\.(tf|tfvars)$/.test(path)) return false;
  const dir = path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
  return folders.map(normaliseFolder).some((f) => (f === "" ? dir === "" : dir === f || dir.startsWith(`${f}/`)));
}

const count = (haystack: string, needle: string) => {
  let n = 0;
  for (let at = haystack.indexOf(needle); at !== -1; at = haystack.indexOf(needle, at + 1)) n++;
  return n;
};

/** Applies the model's edits to the fetched files, or says which rule they break. */
export function applyEdits(files: readonly RepoFile[], edits: readonly Edit[], folders: readonly string[]): GuardrailResult {
  if (edits.length === 0) return fail("no_edits", "The agent proposed no edits.");
  if (edits.length > MAX_EDITS) return fail("size", `The agent proposed ${edits.length} edits; the limit is ${MAX_EDITS}.`);
  const current = new Map(files.map((f) => [f.path, f.content]));
  const original = new Map(current);
  const created = new Set<string>();

  for (const edit of edits) {
    if (!pathAllowed(edit.path, folders)) return fail("path", `${edit.path} isn't a Terraform file in this repository's allowed folders (${folders.map((f) => f || "the root").join(", ")}).`);
    const content = current.get(edit.path);
    if (content === undefined) {
      if (edit.before !== "") return fail("exact_match", `${edit.path} wasn't among the files Assay read, so its "before" text can't be checked.`);
      current.set(edit.path, edit.after);
      created.add(edit.path);
      continue;
    }
    if (edit.before === "") return fail("exact_match", `${edit.path} exists, but the edit gives no "before" text to replace.`);
    const n = count(content, edit.before);
    if (n !== 1) return fail("exact_match", `The "before" text for ${edit.path} matches ${n === 0 ? "nothing" : `${n} places`}; it must match exactly once.`);
    current.set(edit.path, content.replace(edit.before, () => edit.after));
  }

  const changes: FileChange[] = [];
  for (const [path, after] of current) {
    const before = original.get(path) ?? "";
    if (before === after) continue;
    if (before.split("\n").length > MAX_DIFF_LINES || after.split("\n").length > MAX_DIFF_LINES) return fail("size", `${path} is too large to review.`);
    changes.push({ path, before, after, created: created.has(path) });
  }
  if (changes.length === 0) return fail("no_edits", "The edits change nothing.");
  const changedLines = changes.reduce((n, c) => n + changedLineCount(c.before, c.after), 0);
  if (changedLines > MAX_CHANGED_LINES) return fail("size", `The change touches ${changedLines} lines; the limit is ${MAX_CHANGED_LINES}.`);
  return { ok: true, changes, changedLines };
}

type IamCategory = "action" | "resource" | "principal";
const IAM_KEYS: Record<string, IamCategory> = {
  actions: "action",
  not_actions: "action",
  action: "action",
  notaction: "action",
  resources: "resource",
  not_resources: "resource",
  resource: "resource",
  notresource: "resource",
  identifiers: "principal",
  principal: "principal",
  notprincipal: "principal",
  aws: "principal",
  service: "principal",
  federated: "principal",
  canonicaluser: "principal",
};
// A list value holds strings only: `[{` is a list of objects (statements), scanned on its own.
const ASSIGNMENT = /"?([A-Za-z_]+)"?\s*[=:]\s*(\[[^\]{]*\]|"(?:[^"\\]|\\.)*")/g;
const STRING = /"((?:[^"\\]|\\.)*)"/g;

/** Every action, resource and principal string in a file, as category:value with counts. */
export function iamValues(text: string): Map<string, number> {
  const values = new Map<string, number>();
  // JSON inside an HCL string ("{\"Action\": …}") reads the same once unescaped.
  for (const source of [text, text.replace(/\\"/g, '"')]) {
    for (const [, key = "", rhs = ""] of source.matchAll(ASSIGNMENT)) {
      const category = IAM_KEYS[key.toLowerCase()];
      if (!category) continue;
      for (const [, value = ""] of rhs.matchAll(STRING)) values.set(`${category}:${value}`, (values.get(`${category}:${value}`) ?? 0) + 1);
    }
  }
  return values;
}

const structural = (text: string) => ({
  iamResources: (text.match(/resource\s+"aws_iam_[a-z_]+"/g) ?? []).length,
  allows: (text.match(/"?effect"?\s*[=:]\s*"Allow"/gi) ?? []).length,
  conditions: (text.match(/\bcondition\s*\{|"Condition"\s*:/g) ?? []).length,
});

/** Rejects any change that adds an IAM action, resource or principal, a wildcard, an Allow, or drops a condition. */
export function iamCheck(changes: readonly FileChange[]): GuardrailResult | null {
  for (const c of changes) {
    const before = iamValues(c.before);
    for (const [key, n] of iamValues(c.after)) {
      if (n <= (before.get(key) ?? 0)) continue;
      const [category, ...rest] = key.split(":");
      const value = rest.join(":");
      return fail("iam", value.includes("*") ? `The change adds the wildcard ${category} "${value}" in ${c.path}.` : `The change adds the IAM ${category} "${value}" in ${c.path}; fixes never widen access.`);
    }
    const b = structural(c.before);
    const a = structural(c.after);
    if (a.iamResources > b.iamResources) return fail("iam", `The change adds an IAM resource in ${c.path}.`);
    if (a.allows > b.allows) return fail("iam", `The change adds an Allow statement in ${c.path}.`);
    if (a.conditions < b.conditions) return fail("iam", `The change removes an IAM condition in ${c.path}.`);
  }
  return null;
}

/**
 * All code guardrails in order. `target` is the resource's name (bucket, database, repository):
 * a fix may only touch Terraform that already defines it, as a quoted string in a file Assay read.
 * Terraform's own checks run after these (terraform.ts).
 */
export function runGuardrails(files: readonly RepoFile[], edits: readonly Edit[], folders: readonly string[] = DEFAULT_IAC_FOLDERS, target: string | null = null): GuardrailResult {
  if (target !== null && !files.some((f) => f.content.includes(`"${target}"`))) {
    return fail("target", `None of the files Assay read defines "${target}". Don't add Terraform for a resource the repository doesn't manage: return needs_human.`);
  }
  const applied = applyEdits(files, edits, folders);
  if (!applied.ok) return applied;
  return iamCheck(applied.changes) ?? applied;
}
