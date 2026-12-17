import { readFile } from "node:fs/promises";
import { join } from "node:path";

// docs/tdd.md "Agent 2": fixes are template-first. Each fixable test has a reviewed Terraform
// template in packages/controls/remediations/<test-id>.tf.hbs; the model only places it.
// Imported from "@assay/controls/remediations" so screens never bundle the file reads.

const DIR = join(import.meta.dirname, "..", "remediations");

export class TemplateError extends Error {
  override name = "TemplateError";
}

/** The reviewed template for a test, or null when it has none (the test isn't fixable). */
export async function loadTemplate(testId: string): Promise<string | null> {
  if (!/^[A-Z]{2,3}-\d{2}$/.test(testId)) throw new TemplateError(`Not a test id: ${testId}`);
  return readFile(join(DIR, `${testId}.tf.hbs`), "utf8").catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return null;
    throw error;
  });
}

/** Escapes a value for a double-quoted HCL string: quotes, backslashes, newlines and interpolation. */
export function escapeHcl(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/\r/g, "\\r")
    .replace(/\n/g, "\\n")
    // Functions, not strings: "$$" in a replacement string means a single "$".
    .replace(/\$\{/g, () => "$${")
    .replace(/%\{/g, () => "%%{");
}

/** `{{name}}` substitution only: no helpers, no logic. A name without a value is an error. */
export function renderTemplate(template: string, vars: Readonly<Record<string, string>>): string {
  return template.replace(/\{\{\s*([a-z_]+)\s*\}\}/g, (_, name: string) => {
    const value = vars[name];
    if (value === undefined) throw new TemplateError(`Template variable "${name}" has no value.`);
    return escapeHcl(value);
  });
}

/** A Terraform resource label from any name: lowercase letters, digits and underscores. */
export function terraformLabel(name: string): string {
  const label = name.toLowerCase().replace(/[^a-z0-9_]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 60);
  return /^[a-z_]/.test(label) ? label : `r_${label}`;
}

/** The values a template can use, from the finding's resource and the decision's observed fields. */
export function templateVars(resourceRef: string, observed: Readonly<Record<string, unknown>>): Record<string, string> {
  const vars: Record<string, string> = { resource_ref: resourceRef };
  const str = (v: unknown) => (typeof v === "string" || typeof v === "number" ? String(v) : undefined);

  if (resourceRef.startsWith("github:")) {
    const fullName = resourceRef.slice("github:".length);
    const name = fullName.split("/").at(-1) ?? fullName;
    Object.assign(vars, { resource_name: name, repository_name: name, repository: fullName });
  } else if (resourceRef.startsWith("arn:")) {
    const [, , service = "", region = "", , ...rest] = resourceRef.split(":");
    const tail = rest.join(":");
    const name = (tail.split(/[:/]/).at(-1) ?? tail) || service;
    Object.assign(vars, { resource_name: name });
    if (region) vars.region = region;
  } else {
    vars.resource_name = resourceRef;
  }
  vars.resource_label = terraformLabel(vars.resource_name ?? resourceRef);

  const region = str(observed.region);
  if (region) vars.region = region;
  const branch = str(observed.defaultBranch);
  if (branch) vars.default_branch = branch;
  const minimum = str(observed.minimumDays);
  if (minimum) vars.minimum_days = minimum;
  return vars;
}

/**
 * The name the fix's resource must be defined under in the customer's Terraform: a bucket, a
 * database or a repository. Null for account-wide checks (CloudTrail, GuardDuty), which have none.
 */
export function remediationTarget(resourceRef: string): string | null {
  if (/^arn:aws:[a-z0-9-]+:[a-z0-9-]*:\d*:account$/.test(resourceRef)) return null;
  return templateVars(resourceRef, {}).resource_name ?? null;
}

/** The Terraform resource type that defines each fixable test's resource: what code search looks for. */
export const DEFINING_RESOURCE: Readonly<Record<string, string>> = {
  "AWS-04": "aws_db_instance",
  "AWS-05": "aws_s3_bucket",
  "AWS-06": "aws_cloudtrail",
  "AWS-07": "aws_guardduty_detector",
  "AWS-08": "aws_db_instance",
  "GH-02": "github_repository",
  "GH-03": "github_repository",
  "GH-05": "github_repository",
  "GH-06": "github_repository",
};
