import { describe, expect, it } from "vitest";
import { createFakeProvider } from "./fake";
import { AgentOutputError, generate, type RunCtx } from "./generate";
import { policyByKey } from "./policies";
import { policyAgent, policyEvidence, type PolicyInput, type TestFact } from "./policy";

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
const claims = (headings: readonly string[] = template.outline) => ({
  title: template.title,
  sections: headings.map((heading) => ({ heading, sentences: [{ kind: "question", text: "This section applies to everyone", question: "Who owns it?" }] })),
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

describe("policyAgent", () => {
  const ctx = (replies: string[]): RunCtx => ({ orgId: "o1", providerFor: () => createFakeProvider(replies), log: async () => {} });

  it("runs careful, at medium reasoning and low temperature, with its skills in the system prompt", async () => {
    expect(policyAgent).toMatchObject({ tier: "careful", reasoningEffort: "medium", temperature: 0.2 });
    expect(policyAgent.promptVersion).toBe("3+evidence-discipline@1+policy-style@1");
    const provider = createFakeProvider([JSON.stringify(claims())]);
    await generate(policyAgent, input, { orgId: "o1", providerFor: () => provider, log: async () => {} });
    const req = provider.requests[0];
    expect(req?.reasoningEffort).toBe("medium");
    expect(req?.schema?.name).toBe("agent_policy");
    expect(req?.system).toContain("## Skill: evidence-discipline");
    expect(req?.system).toContain("## Skill: policy-style");
    const user = req?.messages.find((m) => m.role === "user")?.content ?? "";
    expect(user).toContain("- Restore testing");
    expect(user).toContain("[E4] AWS check AWS-08");
    expect(user).toContain("<company>Acme, 18 people, stack: AWS, GitHub, Linear</company>");
  });

  it("sends a draft back once for a missing heading, and gives up after that", async () => {
    const missing = JSON.stringify(claims(template.outline.slice(1)));
    const provider = createFakeProvider([missing, JSON.stringify(claims())]);
    const out = await generate(policyAgent, input, { orgId: "o1", providerFor: () => provider, log: async () => {} });
    expect(out.sections.map((s) => s.heading)).toEqual(template.outline);
    expect(JSON.stringify(provider.requests[1]?.messages)).toContain("missing: Purpose and scope");
    await expect(generate(policyAgent, input, ctx([missing, missing]))).rejects.toBeInstanceOf(AgentOutputError);
  });
});
