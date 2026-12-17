import { describe, expect, it } from "vitest";
import { changedLineCount, diffLines } from "./diff";
import { applyEdits, DEFAULT_IAC_FOLDERS, iamValues, pathAllowed, runGuardrails, type RepoFile } from "./guardrails";

const bucket = `resource "aws_s3_bucket" "exports" {
  bucket = "customer-exports"
}
`;
const files: RepoFile[] = [{ path: "infra/s3.tf", content: bucket }];
const pab = `
resource "aws_s3_bucket_public_access_block" "exports" {
  bucket                  = aws_s3_bucket.exports.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}
`;
const goodEdit = { path: "infra/s3.tf", before: `  bucket = "customer-exports"\n}\n`, after: `  bucket = "customer-exports"\n}\n${pab}` };

describe("pathAllowed", () => {
  it("allows .tf and .tfvars inside the allowlisted folders and the root's top level", () => {
    expect(pathAllowed("infra/s3.tf", DEFAULT_IAC_FOLDERS)).toBe(true);
    expect(pathAllowed("terraform/prod/rds.tfvars", DEFAULT_IAC_FOLDERS)).toBe(true);
    expect(pathAllowed("main.tf", DEFAULT_IAC_FOLDERS)).toBe(true);
    expect(pathAllowed("platform/main.tf", ["platform/"])).toBe(true);
  });

  it("refuses other files, other folders and path tricks", () => {
    for (const p of ["infra/deploy.sh", ".github/workflows/ci.yml", "src/main.tf", "infra/../main.tf", "/infra/s3.tf", "infra//s3.tf", "infra\\s3.tf", "infra/./s3.tf"]) {
      expect(pathAllowed(p, DEFAULT_IAC_FOLDERS), p).toBe(false);
    }
    expect(pathAllowed("main.tf", ["infra"])).toBe(false);
  });
});

describe("applyEdits", () => {
  it("applies an exact-match edit and counts the changed lines", () => {
    const r = applyEdits(files, [goodEdit], DEFAULT_IAC_FOLDERS);
    expect(r).toMatchObject({ ok: true, changedLines: 8, changes: [{ path: "infra/s3.tf", created: false }] });
  });

  it("needs the before text exactly once", () => {
    expect(applyEdits(files, [{ ...goodEdit, before: "nothing like this" }], DEFAULT_IAC_FOLDERS)).toMatchObject({ ok: false, rule: "exact_match", reason: 'The "before" text for infra/s3.tf matches nothing; it must match exactly once.' });
    const twice = [{ path: "infra/s3.tf", content: `${bucket}${bucket}` }];
    expect(applyEdits(twice, [goodEdit], DEFAULT_IAC_FOLDERS)).toMatchObject({ ok: false, rule: "exact_match", reason: expect.stringContaining("matches 2 places") });
    expect(applyEdits(files, [{ ...goodEdit, path: "infra/other.tf" }], DEFAULT_IAC_FOLDERS)).toMatchObject({ ok: false, rule: "exact_match" });
    expect(applyEdits(files, [{ ...goodEdit, before: "" }], DEFAULT_IAC_FOLDERS)).toMatchObject({ ok: false, rule: "exact_match" });
  });

  it("creates a new file only with an empty before, and refuses no-ops and big changes", () => {
    expect(applyEdits(files, [{ path: "infra/s3_access.tf", before: "", after: pab }], DEFAULT_IAC_FOLDERS)).toMatchObject({ ok: true, changes: [{ path: "infra/s3_access.tf", created: true }] });
    expect(applyEdits(files, [], DEFAULT_IAC_FOLDERS)).toMatchObject({ ok: false, rule: "no_edits" });
    expect(applyEdits(files, [{ ...goodEdit, after: goodEdit.before }], DEFAULT_IAC_FOLDERS)).toMatchObject({ ok: false, rule: "no_edits" });
    const big = Array.from({ length: 61 }, (_, i) => `# line ${i}`).join("\n");
    expect(applyEdits(files, [{ ...goodEdit, after: `${goodEdit.before}${big}\n` }], DEFAULT_IAC_FOLDERS)).toMatchObject({ ok: false, rule: "size", reason: "The change touches 61 lines; the limit is 60." });
    expect(applyEdits(files, [{ ...goodEdit, path: "infra/run.sh" }], DEFAULT_IAC_FOLDERS)).toMatchObject({ ok: false, rule: "path" });
  });
});

const policy = (actions: string, extra = "") => `data "aws_iam_policy_document" "read" {
  statement {
    effect    = "Allow"
    actions   = [${actions}]
    resources = ["arn:aws:s3:::customer-exports/*"]
${extra}  }
}
`;

describe("IAM diff", () => {
  const original = policy('"s3:GetObject"', '    condition {\n      test = "Bool"\n    }\n');
  const iamFiles = [{ path: "infra/iam.tf", content: original }];
  const edit = (after: string) => [{ path: "infra/iam.tf", before: original, after }];

  it("reads actions, resources and principals from HCL and embedded JSON", () => {
    const values = iamValues(`${policy('"s3:GetObject", "s3:ListBucket"')}\npolicy = jsonencode({ "Statement": [{ "Action": "kms:Decrypt", "Principal": { "AWS": "arn:aws:iam::1:root" } }] })\nx = "{\\"Action\\":\\"sqs:*\\"}"`);
    expect([...values.keys()].sort()).toEqual(["action:kms:Decrypt", "action:s3:GetObject", "action:s3:ListBucket", "action:sqs:*", "principal:arn:aws:iam::1:root", "resource:arn:aws:s3:::customer-exports/*"]);
  });

  it("rejects a widened action, a wildcard, a new principal, a new Allow or a dropped condition", () => {
    expect(runGuardrails(iamFiles, edit(policy('"s3:GetObject", "s3:PutObject"', '    condition {\n      test = "Bool"\n    }\n')))).toMatchObject({ ok: false, rule: "iam", reason: 'The change adds the IAM action "s3:PutObject" in infra/iam.tf; fixes never widen access.' });
    expect(runGuardrails(iamFiles, edit(policy('"s3:*"', '    condition {\n      test = "Bool"\n    }\n')))).toMatchObject({ ok: false, rule: "iam", reason: 'The change adds the wildcard action "s3:*" in infra/iam.tf.' });
    expect(runGuardrails(iamFiles, edit(policy('"s3:GetObject"')))).toMatchObject({ ok: false, rule: "iam", reason: "The change removes an IAM condition in infra/iam.tf." });
    const withPrincipal = `${original}\nresource "aws_s3_bucket_policy" "p" {\n  policy = jsonencode({ Statement = [{ Principal = { AWS = "*" } }] })\n}\n`;
    expect(runGuardrails(iamFiles, edit(withPrincipal))).toMatchObject({ ok: false, rule: "iam", reason: 'The change adds the wildcard principal "*" in infra/iam.tf.' });
    expect(runGuardrails(iamFiles, edit(`${original}\nresource "aws_iam_role" "x" {\n  name = "x"\n}\n`))).toMatchObject({ ok: false, rule: "iam", reason: "The change adds an IAM resource in infra/iam.tf." });
  });

  it("lets a fix that only tightens settings through", () => {
    expect(runGuardrails(files, [goodEdit])).toMatchObject({ ok: true });
    expect(runGuardrails(files, [goodEdit], DEFAULT_IAC_FOLDERS, "customer-exports")).toMatchObject({ ok: true });
  });

  it("refuses to add Terraform for a resource the files don't define", () => {
    expect(runGuardrails(files, [goodEdit], DEFAULT_IAC_FOLDERS, "partner-dropbox")).toMatchObject({ ok: false, rule: "target", reason: expect.stringContaining('defines "partner-dropbox"') });
  });
});

describe("diffLines", () => {
  it("marks added and removed lines with both sides' numbers", () => {
    expect(diffLines("a\nb\nc", "a\nB\nc\nd")).toEqual([
      { kind: "same", text: "a", oldNo: 1, newNo: 1 },
      { kind: "del", text: "b", oldNo: 2, newNo: null },
      { kind: "add", text: "B", oldNo: null, newNo: 2 },
      { kind: "same", text: "c", oldNo: 3, newNo: 3 },
      { kind: "add", text: "d", oldNo: null, newNo: 4 },
    ]);
    expect(changedLineCount("", "x\ny")).toBe(2);
    expect(changedLineCount("x\r\ny", "x\ny")).toBe(0);
  });
});
