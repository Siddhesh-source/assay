import { loadTemplate, renderTemplate, templateVars } from "@assay/controls/remediations";
import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { checkTerraform, resolveBinary, TERRAFORM_VERSION } from "./terraform";

/** CI installs the pinned binary (setup-terraform); elsewhere these run only when it's on PATH. */
function pinnedTerraform(): boolean {
  try {
    return (JSON.parse(execFileSync("terraform", ["version", "-json"], { encoding: "utf8" })) as { terraform_version: string }).terraform_version === TERRAFORM_VERSION;
  } catch {
    return false;
  }
}
const available = pinnedTerraform();
if (process.env.CI && !available) throw new Error(`CI must install Terraform ${TERRAFORM_VERSION}`);

describe("checkTerraform", () => {
  it("is unavailable, not passing, when the binary is missing", async () => {
    const r = await checkTerraform([{ path: "main.tf", content: "" }], ["main.tf"], { bin: "definitely-not-terraform-xyz" });
    expect(r).toEqual({ status: "unavailable", reason: "Terraform isn't installed on this worker (definitely-not-terraform-xyz), so the fix couldn't be checked." });
  });

  it("finds a binary on PATH by name, or not at all", async () => {
    expect(await resolveBinary("node")).toMatch(/node(\.exe)?$/);
    expect(await resolveBinary("node", "")).toBeNull();
    expect(await resolveBinary(process.execPath, "")).toBe(process.execPath);
  });

  it.skipIf(!available)("passes formatted HCL and skips validate without a provider mirror", async () => {
    const r = await checkTerraform([{ path: "infra/main.tf", content: 'resource "aws_guardduty_detector" "main" {\n  enable = true\n}\n' }], ["infra/main.tf"], { pluginDir: null });
    expect(r).toMatchObject({ status: "checked", ok: true, checks: [{ name: "fmt", status: "pass" }, { name: "validate", status: "skipped" }] });
  });

  it.skipIf(!available)("fails HCL that isn't in fmt style", async () => {
    const r = await checkTerraform([{ path: "main.tf", content: 'resource "aws_guardduty_detector" "main" {\nenable=true\n}\n' }], ["main.tf"], { pluginDir: null });
    expect(r).toMatchObject({ status: "checked", ok: false, checks: [{ name: "fmt", status: "fail" }, { name: "validate", status: "skipped" }] });
  });

  it.skipIf(!available)("renders every reviewed template in fmt style", async () => {
    const samples = { "AWS-04": "arn:aws:rds:ap-south-1:1:db:orders", "AWS-05": "arn:aws:s3:::exports", "AWS-06": "arn:aws:cloudtrail::1:account", "AWS-07": "arn:aws:guardduty:eu-west-1:1:account", "AWS-08": "arn:aws:rds:ap-south-1:1:db:orders", "GH-02": "github:acme/api", "GH-03": "github:acme/api", "GH-05": "github:acme/api", "GH-06": "github:acme/api" };
    const files = await Promise.all(
      Object.entries(samples).map(async ([id, ref]) => ({ path: `${id}.tf`, content: renderTemplate((await loadTemplate(id)) ?? "", templateVars(ref, { defaultBranch: "main", minimumDays: 7, region: "eu-west-1" })) })),
    );
    const r = await checkTerraform(files, files.map((f) => f.path), { pluginDir: null });
    expect(r).toMatchObject({ status: "checked", ok: true });
    expect(r.status === "checked" ? r.checks.find((c) => c.name === "fmt") : null).toMatchObject({ status: "pass" });
  });
});
