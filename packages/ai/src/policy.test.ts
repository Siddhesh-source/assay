import { describe, expect, it } from "vitest";
import { createFakeProvider } from "./fake";
import { AgentOutputError, generate, type RunCtx } from "./generate";
import { policyByKey } from "./policies";
import { claimsIn, policyAgent, policyEvidence, policyProblems, type PolicyDraft, type PolicyInput, type TestFact } from "./policy";

const template = policyByKey("business-continuity");
if (!template) throw new Error("catalogue changed");

const backups: TestFact = {
  testId: "AWS-08",
  title: "RDS automated backups on, retention at least 7 days",
  status: "pass",
  finishedAt: "2026-12-17T09:00:00.000Z",
  resources: 2,
  failing: 0,
  observed: { backupRetentionPeriod: 14, engine: "postgres" },
  evidenceId: "0190f4c0-0000-7000-8000-000000000001",
  seq: "42",
};
const evidence = policyEvidence({ template, profile: { headcount: 18, stack: ["AWS", "GitHub", "Linear"] }, integrations: ["github", "aws", "aws"], tests: [backups, { ...backups, testId: "GH-02" }] });
const input: PolicyInput = {
  policy: { key: template.key, title: template.title, purpose: template.purpose, criteria: template.criteria, outline: template.outline },
  company: { name: "Acme", headcount: 18, stack: ["AWS", "GitHub", "Linear"] },
  evidence,
};
const draft = (overrides: Partial<Record<string, string>> = {}): PolicyDraft => ({
  title: template.title,
  sections: template.outline.map((heading) => ({ heading, body_md: overrides[heading] ?? "This section applies to everyone [OWNER TO CONFIRM: who owns it?]." })),
  open_questions: ["who owns it?"],
});

describe("policyEvidence", () => {
  it("lists the profile, each integration once, and only the tests this policy covers", () => {
    expect(evidence.map((e) => e.id)).toEqual(["E1", "E2", "E3", "E4"]);
    expect(evidence[0]?.summary).toBe("Company profile entered by the owner: 18 people; stack: AWS, GitHub, Linear.");
    expect(evidence[1]?.source).toEqual({ kind: "integration", integration: "aws" });
    expect(evidence[3]).toMatchObject({
      summary: 'AWS check AWS-08 "RDS automated backups on, retention at least 7 days" passed on 2 of 2 resources in the latest automated check (2026-12-17). Observed: backupRetentionPeriod=14, engine=postgres.',
      source: { kind: "test", testId: "AWS-08", status: "pass", seq: "42" },
    });
    expect(evidence.some((e) => e.summary.includes("GH-02"))).toBe(false);
  });
});

describe("policyProblems", () => {
  it("accepts facts backed by the evidence they cite, and open questions for the rest", () => {
    const ok = draft({ Backups: "We keep automated RDS backups for 14 days [E4]. We test restores [OWNER TO CONFIRM: how often, and who checks the result?]." });
    expect(policyProblems(input, ok)).toEqual([]);
  });

  it("rejects an uncited tool or number, a number the cited item doesn't hold, and unknown ids", () => {
    const bad = draft({
      Backups: "We keep backups for 30 days [E4]. Backups are copied to Google Cloud. Restores are tested quarterly [E9].",
      "Restore testing": "Our team of 18 runs drills.",
    });
    const problems = policyProblems(input, bad);
    expect(problems.some((p) => p.includes('"30" isn\'t in the evidence cited'))).toBe(true);
    expect(problems.some((p) => p.includes('Uncited "Google Cloud"'))).toBe(true);
    expect(problems.some((p) => p.startsWith("E9 isn't in the EVIDENCE list"))).toBe(true);
    expect(problems.some((p) => p.includes('Uncited "18"'))).toBe(true);
  });

  it("does not let a date's digits back an unrelated number", () => {
    expect(policyProblems(input, draft({ Backups: "We keep 17 snapshots [E4]." })).some((p) => p.includes('"17"'))).toBe(true);
  });

  it("checks the outline, the length, markdown and compliance claims", () => {
    const off: PolicyDraft = { ...draft({ Backups: `We are SOC 2 compliant. ${"word ".repeat(901)}` }), sections: draft().sections.slice(1) };
    off.sections.push({ heading: "Extra", body_md: "## Heading\n<b>x</b>" });
    const problems = policyProblems(input, off);
    expect(problems.some((p) => p.startsWith("Use exactly the OUTLINE headings; missing: Purpose and scope"))).toBe(true);
    expect(problems.some((p) => p.includes("headings, links or HTML"))).toBe(true);
    const long = policyProblems(input, draft({ Backups: `We are SOC 2 compliant. ${"word ".repeat(901)}` }));
    expect(long.some((p) => p.includes("keep it under 900"))).toBe(true);
    expect(long.some((p) => p.includes("SOC 2 compliant"))).toBe(true);
  });

  it("ignores SOC 2, criteria ids and numbers inside confirm markers", () => {
    expect(claimsIn("This supports SOC 2 criteria CC6.1 [OWNER TO CONFIRM: is 90 days right?].", [])).toEqual([]);
    expect(claimsIn("We use `backupRetentionPeriod` in AWS-08 and Linear.", ["Linear"])).toEqual(["AWS-08", "Linear", "backupRetentionPeriod"]);
    expect(claimsIn("Checked on 2026-12-17 in AWS.", [])).toEqual(["2026-12-17", "AWS"]);
  });
});

describe("policyAgent", () => {
  const ctx = (replies: string[]): RunCtx => ({ orgId: "o1", providerFor: () => createFakeProvider(replies), log: async () => {} });

  it("renders the outline and evidence, and repairs once on a post-check problem", async () => {
    const bad = JSON.stringify(draft({ Backups: "We keep backups for 30 days [E4]." }));
    const good = JSON.stringify(draft({ Backups: "We keep backups for 14 days [E4]." }));
    const provider = createFakeProvider([bad, good]);
    const out = await generate(policyAgent, input, { orgId: "o1", providerFor: () => provider, log: async () => {} });
    expect(out.sections.find((s) => s.heading === "Backups")?.body_md).toBe("We keep backups for 14 days [E4].");
    const user = provider.requests[0]?.messages.find((m) => m.role === "user")?.content ?? "";
    expect(user).toContain("- Restore testing");
    expect(user).toContain("[E4] AWS check AWS-08");
    expect(user).toContain("<company>Acme, 18 people, stack: AWS, GitHub, Linear</company>");
    expect(JSON.stringify(provider.requests[1]?.messages)).toContain('\\"30\\" isn\'t in the evidence cited');
  });

  it("gives up after one repair", async () => {
    const bad = JSON.stringify(draft({ Backups: "Backups go to Google Cloud." }));
    await expect(generate(policyAgent, input, ctx([bad, bad]))).rejects.toBeInstanceOf(AgentOutputError);
  });
});
