import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { AWS_TESTS, GITHUB_TESTS, GOOGLE_TESTS } from "./index";
import { DEFINING_RESOURCE, escapeHcl, loadTemplate, remediationTarget, renderTemplate, templateVars, terraformLabel, TemplateError } from "./remediations";

const ALL = [...AWS_TESTS, ...GITHUB_TESTS, ...GOOGLE_TESTS];

/** A realistic failing resource for each fixable test. */
const SAMPLES: Record<string, { ref: string; observed: Record<string, unknown> }> = {
  "AWS-04": { ref: "arn:aws:rds:ap-south-1:123456789012:db:orders", observed: { storageEncrypted: false, region: "ap-south-1" } },
  "AWS-05": { ref: "arn:aws:s3:::customer-exports", observed: {} },
  "AWS-06": { ref: "arn:aws:cloudtrail::123456789012:account", observed: { trails: [] } },
  "AWS-07": { ref: "arn:aws:guardduty:eu-west-1:123456789012:account", observed: { region: "eu-west-1", detectors: [] } },
  "AWS-08": { ref: "arn:aws:rds:ap-south-1:123456789012:db:orders", observed: { backupRetentionDays: 1, minimumDays: 7 } },
  "GH-02": { ref: "github:acme/api", observed: { defaultBranch: "main" } },
  "GH-03": { ref: "github:acme/api", observed: { defaultBranch: "main" } },
  "GH-05": { ref: "github:acme/api", observed: { dependabotAlerts: false } },
  "GH-06": { ref: "github:acme/api", observed: { secretScanning: false } },
};

describe("remediation templates", () => {
  it("exist exactly for the tests the registry marks fixable", async () => {
    const files = (await readdir(join(import.meta.dirname, "..", "remediations"))).map((f) => f.replace(/\.tf\.hbs$/, "")).sort();
    expect(files).toEqual(ALL.filter((t) => t.fixable).map((t) => t.id).sort());
    expect(Object.keys(SAMPLES).sort()).toEqual(files);
    expect(Object.keys(DEFINING_RESOURCE).sort()).toEqual(files);
  });

  it.each(Object.entries(SAMPLES))("%s renders from its resource with nothing left over", async (testId, { ref, observed }) => {
    const template = await loadTemplate(testId);
    expect(template).not.toBeNull();
    const out = renderTemplate(template ?? "", templateVars(ref, observed));
    expect(out).not.toMatch(/\{\{|\}\}/);
    expect(out).toContain(`Assay fix for ${testId}`);
    expect(out.split("{").length).toBe(out.split("}").length); // balanced blocks
    expect(out).not.toMatch(/"\*"/); // no wildcards, ever
  });

  it("returns null for a test without a template and refuses a path", async () => {
    expect(await loadTemplate("AWS-01")).toBeNull();
    await expect(loadTemplate("../../etc/passwd")).rejects.toThrow(TemplateError);
  });
});

describe("renderTemplate", () => {
  it("escapes values so a resource name can't break out of its string", () => {
    expect(renderTemplate('a = "{{x}}"', { x: 'evil" }\nresource "x" "y" { ${var.z}' })).toBe('a = "evil\\" }\\nresource \\"x\\" \\"y\\" { $${var.z}"');
    expect(escapeHcl("%{ if true }\\")).toBe("%%{ if true }\\\\");
  });

  it("fails on a variable it has no value for", () => {
    expect(() => renderTemplate("{{region}}", {})).toThrow('Template variable "region" has no value.');
  });
});

describe("templateVars", () => {
  it("derives names, labels and region from ARNs and repo refs", () => {
    expect(templateVars("arn:aws:rds:ap-south-1:1:db:orders-prod", {})).toMatchObject({ resource_name: "orders-prod", resource_label: "orders_prod", region: "ap-south-1" });
    expect(templateVars("arn:aws:s3:::9-logs.example", {})).toMatchObject({ resource_name: "9-logs.example", resource_label: "r_9_logs_example" });
    expect(templateVars("github:acme/api", { defaultBranch: "main" })).toMatchObject({ repository: "acme/api", repository_name: "api", default_branch: "main" });
    expect(terraformLabel("Évil Name!!")).toBe("vil_name");
  });
});

describe("remediationTarget", () => {
  it("names the bucket, database or repo, and nothing for account-wide checks", () => {
    expect(remediationTarget("arn:aws:s3:::customer-exports")).toBe("customer-exports");
    expect(remediationTarget("arn:aws:rds:ap-south-1:1:db:orders")).toBe("orders");
    expect(remediationTarget("github:acme/api")).toBe("api");
    expect(remediationTarget("arn:aws:cloudtrail::123456789012:account")).toBeNull();
    expect(remediationTarget("arn:aws:guardduty:eu-west-1:123456789012:account")).toBeNull();
  });
});
