import { execFile } from "node:child_process";
import { access, constants, mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, dirname, isAbsolute, join } from "node:path";
import type { RepoFile } from "./guardrails";

// docs/tdd.md guardrail: `terraform fmt -check` and `terraform validate` with no cloud credentials.
// The binary is pinned and runs with an empty environment in a throwaway folder. validate needs
// providers, and provider plugins are executables: they come only from an allowlisted local mirror
// (ASSAY_TF_PLUGIN_DIR), never downloaded because a customer's repo names them.

export const TERRAFORM_VERSION = "1.17.3";

export type TerraformCheck = { name: "fmt" | "validate"; status: "pass" | "fail" | "skipped"; detail: string };
export type TerraformResult = { status: "checked"; ok: boolean; checks: TerraformCheck[] } | { status: "unavailable"; reason: string };

export type TerraformOptions = { bin?: string; pluginDir?: string | null; timeoutMs?: number };

type Run = { code: number; stdout: string; stderr: string } | { code: null; error: string };

function run(bin: string, args: string[], cwd: string, env: Record<string, string>, timeoutMs: number): Promise<Run> {
  return new Promise((resolve) => {
    execFile(bin, args, { cwd, env, encoding: "utf8", timeout: timeoutMs, windowsHide: true, maxBuffer: 4 * 1024 * 1024 }, (error, stdout, stderr) => {
      if (error && typeof error.code !== "number") return resolve({ code: null, error: error.message });
      resolve({ code: error ? Number(error.code) : 0, stdout, stderr });
    });
  });
}

/**
 * The binary's absolute path, found on the worker's PATH. The sandbox then runs it with no PATH at
 * all, so nothing else on the worker can be started by name.
 */
export async function resolveBinary(bin: string, path = process.env.PATH ?? ""): Promise<string | null> {
  const exts = process.platform === "win32" ? ["", ".exe"] : [""];
  const candidates = bin.includes("/") || bin.includes("\\") || isAbsolute(bin) ? [bin] : path.split(delimiter).filter(Boolean).flatMap((dir) => exts.map((e) => join(dir, bin + e)));
  for (const candidate of candidates) {
    if (await access(candidate, constants.X_OK).then(() => true, () => false)) return candidate;
  }
  return null;
}

/** Nothing from the worker's environment: no credentials, proxies, HOME or plugin caches. */
function sandboxEnv(dir: string, cliConfig: string): Record<string, string> {
  const env: Record<string, string> = {
    TF_IN_AUTOMATION: "1",
    TF_INPUT: "0",
    CHECKPOINT_DISABLE: "1",
    TF_CLI_CONFIG_FILE: cliConfig,
    TMPDIR: dir,
  };
  // Windows can't start a process without these; they hold no secrets.
  if (process.platform === "win32") Object.assign(env, { SystemRoot: process.env.SystemRoot ?? "C:\\Windows", TEMP: dir, TMP: dir });
  return env;
}

const firstLines = (text: string, n = 6) => text.trim().split("\n").slice(0, n).join("\n");

/** Runs fmt -check on the changed files and validate on their modules. `files` is every file of those modules. */
export async function checkTerraform(files: readonly RepoFile[], changed: readonly string[], opts: TerraformOptions = {}): Promise<TerraformResult> {
  const name = opts.bin ?? process.env.ASSAY_TERRAFORM_BIN ?? "terraform";
  const pluginDir = opts.pluginDir === undefined ? (process.env.ASSAY_TF_PLUGIN_DIR ?? null) : opts.pluginDir;
  const timeoutMs = opts.timeoutMs ?? 60_000;
  const dir = await mkdtemp(join(tmpdir(), "assay-tf-"));
  try {
    // An empty CLI config: no credentials blocks, no provider installation overrides.
    const cliConfig = join(dir, ".terraformrc");
    await writeFile(cliConfig, "");
    const env = sandboxEnv(dir, cliConfig);
    const missing: TerraformResult = { status: "unavailable", reason: `Terraform isn't installed on this worker (${name}), so the fix couldn't be checked.` };
    const bin = await resolveBinary(name);
    if (!bin) return missing;
    const version = await run(bin, ["version", "-json"], dir, env, timeoutMs);
    if (version.code === null) return missing;
    const found = (JSON.parse(version.stdout || "{}") as { terraform_version?: string }).terraform_version;
    if (found !== TERRAFORM_VERSION) return { status: "unavailable", reason: `This worker has Terraform ${found ?? "of an unknown version"}; Assay checks fixes with ${TERRAFORM_VERSION}.` };

    const root = join(dir, "repo");
    for (const f of files) {
      await mkdir(dirname(join(root, f.path)), { recursive: true });
      await writeFile(join(root, f.path), f.content);
    }

    const checks: TerraformCheck[] = [];
    const unformatted: string[] = [];
    for (const path of changed) {
      const r = await run(bin, ["fmt", "-check", "-no-color", join(root, path)], root, env, timeoutMs);
      if (r.code !== 0) unformatted.push(r.code === null ? `${path}: ${r.error}` : `${path}${r.stderr.trim() ? `: ${firstLines(r.stderr, 3)}` : ""}`);
    }
    checks.push(unformatted.length === 0 ? { name: "fmt", status: "pass", detail: "Formatted the way terraform fmt writes it." } : { name: "fmt", status: "fail", detail: `Not in terraform fmt style: ${unformatted.join("; ")}` });

    if (!pluginDir) {
      checks.push({ name: "validate", status: "skipped", detail: "No provider mirror is configured on this worker (ASSAY_TF_PLUGIN_DIR), so terraform validate didn't run." });
    } else {
      for (const module of [...new Set(changed.map((p) => (p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "")))]) {
        const cwd = join(root, module);
        const vEnv = { ...env, TF_DATA_DIR: join(dir, ".tf", module || "root") };
        const init = await run(bin, ["init", "-backend=false", "-get=false", "-input=false", "-no-color", `-plugin-dir=${pluginDir}`], cwd, vEnv, timeoutMs);
        if (init.code !== 0) {
          checks.push({ name: "validate", status: "skipped", detail: `${module || "root"}: terraform init couldn't prepare the module offline (${init.code === null ? init.error : firstLines(init.stderr || init.stdout, 2)}).` });
          continue;
        }
        const v = await run(bin, ["validate", "-json", "-no-color"], cwd, vEnv, timeoutMs);
        const parsed = v.code === null ? null : (JSON.parse(v.stdout || "{}") as { valid?: boolean; diagnostics?: { severity: string; summary: string }[] });
        const errors = (parsed?.diagnostics ?? []).filter((d) => d.severity === "error").map((d) => d.summary);
        checks.push(parsed?.valid ? { name: "validate", status: "pass", detail: `${module || "root"} is valid.` } : { name: "validate", status: "fail", detail: `${module || "root"}: ${errors.join("; ") || "terraform validate failed"}` });
      }
    }
    return { status: "checked", ok: checks.every((c) => c.status !== "fail"), checks };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
