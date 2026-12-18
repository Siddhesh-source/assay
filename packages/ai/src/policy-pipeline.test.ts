import { describe, expect, it } from "vitest";
import { createFakeProvider, type FakeReply } from "./fake";
import type { RunCtx } from "./generate";
import { policyByKey } from "./policies";
import { policyEvidence, type PolicyInput, type TestFact } from "./policy";
import { runPolicyPipeline, type TraceEvent } from "./policy-pipeline";

const template = policyByKey("business-continuity");
if (!template) throw new Error("catalogue changed");
const backups: TestFact = {
  testId: "AWS-08",
  title: "RDS automated backups on, retention at least 7 days",
  status: "pass",
  finishedAt: "2026-12-17T09:00:00.000Z",
  resources: 2,
  failing: 0,
  observed: { backupRetentionPeriod: 14 },
  evidenceId: null,
  seq: null,
};
// E1 profile, E2 aws, E3 AWS-08
const evidence = policyEvidence({ template, profile: { headcount: 9, stack: ["AWS"] }, integrations: ["aws"], tests: [backups] });
const input: PolicyInput = { policy: { key: template.key, title: template.title, purpose: template.purpose, criteria: template.criteria, outline: template.outline }, company: { name: "Pine", headcount: 9, stack: ["AWS"] }, evidence };

const good = { kind: "fact", text: "Automated backups are on for our databases", cites: ["E3"], quote: "RDS automated backups on" };
const draft = (backupSentences: Record<string, unknown>[]) =>
  JSON.stringify({
    title: template.title,
    sections: [
      { heading: "Purpose and scope", sentences: [{ kind: "fact", text: "We are a 9-person team on AWS", cites: ["E1"], quote: "9 people; stack: AWS" }] },
      { heading: "Backups", sentences: backupSentences },
      { heading: "Restore testing", sentences: [{ kind: "question", text: "We test restores", question: "How often?" }] },
      { heading: "Recovery objectives", sentences: [{ kind: "rule", text: "We restore service as fast as we can" }] },
    ],
  });
const verdicts = (v: Record<string, string>) => JSON.stringify({ verdicts: Object.entries(v).map(([id, verdict]) => ({ id, verdict, reason: verdict === "supported" ? "" : "evidence says otherwise" })) });

function run(replies: FakeReply[], opts: { judge?: boolean } = {}) {
  const provider = createFakeProvider(replies);
  const events: TraceEvent[] = [];
  const ctx: RunCtx = { orgId: "o1", providerFor: () => provider, log: async () => {} };
  return { provider, events, result: runPolicyPipeline(input, ctx, { ...opts, trace: (e) => events.push(e) }) };
}

describe("runPolicyPipeline", () => {
  it("keeps a clean draft after one judge pass: two requests, nothing repaired", async () => {
    const { result, provider, events } = run([draft([good]), verdicts({ "s0.0": "supported", "s1.0": "supported" })]);
    const { draft: out, report } = await result;
    expect(report).toEqual({ sentences: 4, firstPass: {}, rounds: 0, fallbacks: 0, judged: true, requests: 2 });
    expect(out.sections.find((s) => s.heading === "Backups")?.body_md).toBe("Automated backups are on for our databases [E3].");
    expect(out.open_questions).toEqual(["How often?"]);
    // The judge runs on the check tier, sees only cited sentences, and gets the cited evidence.
    const judged = provider.requests[1];
    expect(judged?.temperature).toBe(0);
    expect(judged?.messages[0]?.content).toContain('<claim id="s1.0" kind="fact">');
    expect(judged?.messages[0]?.content).toContain("[E3] AWS check AWS-08");
    expect(judged?.messages[0]?.content).not.toContain("s2.0");
    expect(events.map((e) => e.stage)).toEqual(["draft", "verify", "judge", "done"]);
  });

  it("repairs only the failing sentences: code's finding and the judge's, then re-judges what was rewritten", async () => {
    const bad = [
      { kind: "fact", text: "Backups are kept for 30 days", cites: ["E3"], quote: "backupRetentionPeriod=14" },
      { kind: "fact", text: "Backups are encrypted", cites: ["E3"], quote: "RDS automated backups on" },
    ];
    const repair: FakeReply = (req) => {
      const user = req.messages[0]?.content ?? "";
      expect(user).toContain('<sentence id="s1.0">');
      expect(user).toContain('"30" isn\'t in the evidence cited');
      expect(user).toContain('<sentence id="s1.1">');
      expect(user).toContain("A reviewer found this unsupported");
      expect(user).not.toContain('<sentence id="s0.0">');
      return JSON.stringify({
        fixes: [
          { id: "s1.0", action: "replace", sentence: { kind: "fact", text: "Backups are kept for 14 days", cites: ["E3"], quote: "backupRetentionPeriod=14" } },
          { id: "s1.1", action: "question", sentence: { kind: "question", text: "Backups are encrypted", question: "Are backups encrypted, and with which keys?" } },
        ],
      });
    };
    const { result, provider } = run([draft(bad), verdicts({ "s0.0": "supported", "s1.1": "unsupported" }), repair, verdicts({ "s1.0": "supported" })]);
    const { draft: out, report } = await result;
    expect(report).toMatchObject({ firstPass: { unsupported_detail: 1, unsupported: 1 }, rounds: 1, fallbacks: 0, requests: 4 });
    expect(out.sections.find((s) => s.heading === "Backups")?.body_md).toBe(
      "Backups are kept for 14 days [E3]. Backups are encrypted [OWNER TO CONFIRM: Are backups encrypted, and with which keys?].",
    );
    expect(provider.requests[3]?.messages[0]?.content).toContain('<claim id="s1.0"');
    expect(provider.requests[3]?.messages[0]?.content).not.toContain('<claim id="s0.0"');
  });

  it("turns a sentence repair can't fix into an owner question instead of losing the draft", async () => {
    const contradicted = { kind: "fact", text: "Backups are off", cites: ["E3"], quote: "RDS automated backups on" };
    const sameAgain = JSON.stringify({ fixes: [{ id: "s1.0", action: "replace", sentence: contradicted }] });
    const { result, events } = run([draft([contradicted]), verdicts({ "s0.0": "supported", "s1.0": "contradicted" }), sameAgain, verdicts({ "s1.0": "contradicted" })]);
    const { draft: out, report } = await result;
    expect(report).toMatchObject({ firstPass: { contradicted: 1 }, rounds: 1, fallbacks: 1 });
    expect(out.sections.find((s) => s.heading === "Backups")?.body_md).toBe('[OWNER TO CONFIRM: Is this accurate, and what are the details? "Backups are off"]');
    expect(events.find((e) => e.stage === "fallback")?.note).toBe("1 sentence(s) became owner questions");
  });

  it("keeps code's checks when the judge can't answer, and says the judge didn't run", async () => {
    const nonsense = JSON.stringify({ verdicts: [] });
    const { result, events } = run([draft([good]), nonsense, nonsense]);
    const { report } = await result;
    expect(report).toMatchObject({ judged: false, fallbacks: 0, requests: 3 });
    expect(events.find((e) => e.stage === "judge")?.note).toMatch(/^judge unavailable/);
  });

  it("never leaves a section empty after a delete", async () => {
    const invented = { kind: "rule", text: "Backups are copied off-site every night" };
    const del = JSON.stringify({ fixes: [{ id: "s1.0", action: "delete" }] });
    const { result } = run([draft([invented]), verdicts({ "s0.0": "supported" }), del], {});
    const { draft: out, report } = await result;
    expect(report).toMatchObject({ rounds: 1, fallbacks: 0 });
    expect(out.sections.find((s) => s.heading === "Backups")?.body_md).toBe('[OWNER TO CONFIRM: What should the "Backups" section say?]');
  });

  it("lets the judge overrule a rule only by contradiction: code already checked its details", async () => {
    const scope = { kind: "rule", text: "This policy covers our AWS account", cites: ["E1"] };
    const { result } = run([draft([good, scope]), verdicts({ "s0.0": "supported", "s1.0": "supported", "s1.1": "unsupported" })]);
    const { report } = await result;
    expect(report).toMatchObject({ firstPass: {}, rounds: 0, fallbacks: 0, requests: 2 });
  });

  it("can run without a judge", async () => {
    const { result } = run([draft([good])], { judge: false });
    expect((await result).report).toMatchObject({ judged: false, requests: 1 });
  });
});
