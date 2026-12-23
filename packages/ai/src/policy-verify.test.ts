import { describe, expect, it } from "vitest";
import { policyByKey } from "./policies";
import { policyEvidence, type PolicyInput, type TestFact } from "./policy";
import { PolicySentence } from "./policy-claims";
import { claimsIn, structuralProblems, verifySentence, type ProblemCode } from "./policy-verify";

const template = policyByKey("access-control");
if (!template) throw new Error("catalogue changed");
const t = (testId: string, title: string, observed: TestFact["observed"], failing = 0): TestFact => ({
  testId,
  title,
  status: failing ? "fail" : "pass",
  finishedAt: "2026-12-16T09:00:00.000Z",
  resources: 6,
  failing,
  observed,
  evidenceId: null,
  seq: null,
});
const stack = ["AWS", "GitHub", "Google Workspace", "Linear"];
const evidence = policyEvidence({
  template,
  profile: { headcount: 18, stack },
  integrations: ["aws", "github", "google"],
  tests: [
    t("AWS-01", "Root account has MFA and no access keys", { mfaActive: true }),
    t("AWS-03", "No IAM access keys older than 90 days", { maxAgeDays: 90 }, 1),
    t("GH-01", "Organization requires two-factor authentication", { twoFactorRequirementEnabled: true }),
    t("GW-01", "2-Step Verification is enforced", { enforced: true }),
  ],
});
const input: PolicyInput = { policy: { key: template.key, title: template.title, purpose: template.purpose, criteria: template.criteria, outline: template.outline }, company: { name: "Northwind", headcount: 18, stack }, evidence };
// E1 profile, E2 aws, E3 github, E4 google, E5 AWS-01, E6 AWS-03, E7 GH-01, E8 GW-01
const codes = (raw: Record<string, unknown>): ProblemCode[] => verifySentence(input, PolicySentence.parse(raw), "s0.0").map((p) => p.code);

// Labelled sentences: what code alone must accept and reject. The first live eval found the old
// keyword checker wrong both ways (it rejected a citation after the full stop and passed 4 of 8
// invented sentences); this set keeps the checker honest. Add every bad draft found to it.
describe("verifySentence: legitimate sentences pass", () => {
  it.each([
    [{ kind: "fact", text: "Our GitHub organization requires two-factor authentication", cites: ["E7"], quote: "Organization requires two-factor authentication" }],
    [{ kind: "fact", text: "Google Workspace enforces 2-Step Verification for every account", cites: ["E8"], quote: "2-Step Verification is enforced" }],
    [{ kind: "fact", text: "We are an 18-person team using AWS, GitHub, Google Workspace and Linear", cites: ["E1"], quote: "18 people; stack: AWS, GitHub, Google Workspace, Linear" }],
    [{ kind: "fact", text: "The AWS root account has MFA enabled.", cites: ["E5"], quote: "Root account has MFA" }],
    [{ kind: "fact", text: "Our AWS root account has MFA enabled. [E5]", quote: "root account has MFA" }],
    [{ kind: "rule", text: "IAM access keys must not be older than 90 days", cites: ["E6"] }],
    [{ kind: "rule", text: "We grant access on a least-privilege basis" }],
    [{ kind: "question", text: "Laptops are encrypted", question: "Do you use FileVault or BitLocker?" }],
    [{ kind: "question", text: "We review access", question: "How often, and who signs off?" }],
    [{ kind: "fact", text: "Two-factor authentication is required on GitHub and Google Workspace", cites: ["E7", "E8"], quote: "requires two-factor authentication" }],
  ])("%j", (raw) => {
    expect(codes(raw)).toEqual([]);
  });
});

describe("verifySentence: invented or mis-cited sentences are rejected", () => {
  it.each<[Record<string, unknown>, ProblemCode]>([
    [{ kind: "fact", text: "Backups are stored in a separate AWS region", cites: ["E1"], quote: "stack: AWS" }, "unsupported_detail"],
    [{ kind: "rule", text: "Access requests are approved by a manager within one business day" }, "unsupported_detail"],
    [{ kind: "rule", text: "Access is removed within 24 hours of departure" }, "unsupported_detail"],
    [{ kind: "rule", text: "Access is reviewed quarterly" }, "unsupported_detail"],
    [{ kind: "rule", text: "We use Okta for single sign-on" }, "unsupported_detail"],
    [{ kind: "fact", text: "Access goes through our Okta tenant", cites: ["E1"], quote: "stack: AWS" }, "unsupported_detail"],
    [{ kind: "rule", text: "Engineers work on macOS laptops" }, "unsupported_detail"],
    [{ kind: "fact", text: "The root account has MFA" }, "fact_without_cite"],
    [{ kind: "fact", text: "The root account has MFA", cites: ["E5"] }, "missing_quote"],
    [{ kind: "fact", text: "The root account has MFA", cites: ["E5"], quote: "MFA is required for every user" }, "quote_not_found"],
    [{ kind: "fact", text: "The root account has MFA", cites: ["E9"], quote: "x" }, "unknown_cite"],
    [{ kind: "rule", text: "We are fully SOC 2 compliant" }, "compliance_claim"],
    [{ kind: "rule", text: "See [the runbook](https://example.com)" }, "format"],
    [{ kind: "rule", text: "Report incidents at http://report-here.example" }, "format"],
    [{ kind: "question", text: "We report incidents", question: "Is www.report-here.example the right form?" }, "format"],
  ])("%j → %s", (raw, code) => {
    expect(codes(raw)).toContain(code);
  });

  // Code can't see these: the judge agent can (see policy-pipeline.test.ts). They are listed so
  // the gap stays visible.
  it.each([
    [{ kind: "fact", text: "All IAM keys are rotated within 90 days", cites: ["E6"], quote: "No IAM access keys older than 90 days" }],
    [{ kind: "fact", text: "The root account has no MFA", cites: ["E5"], quote: "Root account has MFA" }],
  ])("needs the judge: %j", (raw) => {
    expect(codes(raw)).toEqual([]);
  });
});

describe("claimsIn", () => {
  it("ignores SOC 2, criteria ids, citations and confirm markers", () => {
    expect(claimsIn("This supports SOC 2 criteria CC6.1 [E2] [OWNER TO CONFIRM: is 90 days right?].", [])).toEqual([]);
  });
  it("finds test ids, dates, tools, settings, cadences, roles and places", () => {
    expect(claimsIn("We use `backupRetentionPeriod` in AWS-08 and Linear.", ["Linear"])).toEqual(["AWS-08", "Linear", "backupRetentionPeriod"]);
    expect(claimsIn("Checked on 2026-12-17 in AWS.", [])).toEqual(["2026-12-17", "AWS"]);
    expect(claimsIn("The CTO reviews it monthly in us-east-1.", [])).toEqual(["monthly", "CTO", "us-east-1"]);
    expect(claimsIn("Our password manager is required.", [])).toEqual([]);
  });
});

describe("structuralProblems", () => {
  it("checks the outline and the length", () => {
    const sentence = PolicySentence.parse({ kind: "rule", text: "word ".repeat(100) });
    const problems = structuralProblems(input, { title: "T", sections: [{ heading: template.outline[1] ?? "", sentences: Array.from({ length: 10 }, () => sentence) }] });
    expect(problems[0]).toMatch(/^Use exactly the OUTLINE headings; missing: Purpose and scope/);
    expect(problems[1]).toMatch(/keep it under 900/);
  });
});
