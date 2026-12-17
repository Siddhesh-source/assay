import { describe, expect, it } from "vitest";
import { explainAgent, explainProblems, type ExplainInput, type Explanation } from "./explain";
import { composePrompt, parsePromptFile, parseSkillFile, renderTemplate } from "./prompt-file";

const input: ExplainInput = {
  test: { id: "AWS-05", title: "S3 buckets block public access and encrypt by default", criteria: ["CC6.1", "CC6.6"] },
  result: { resourceRef: "arn:aws:s3:::acme-public", observed: { effectivePublicAccessBlock: { blockPublicPolicy: false, restrictPublicBuckets: false }, defaultEncryption: null, objects: 12 } },
};
const good: Explanation = {
  headline: "S3 bucket acme-public allows public access",
  why_it_matters: "Anyone on the internet could read what is in it.",
  what_we_saw: "effectivePublicAccessBlock.blockPublicPolicy is `false` and defaultEncryption is null for 12 objects.",
  auditor_angle: "Under CC6.1 an auditor asks for proof public access is blocked.",
  effort: "minutes",
};

describe("explain prompt", () => {
  it("renders the TDD template exactly from prompts/explain.md", () => {
    const { system, user } = explainAgent.render(input);
    expect(system.startsWith("You explain one failing security check to a busy software engineer at a startup.")).toBe(true);
    expect(system).toContain('Never claim the company is or is not "SOC 2 compliant". Only an auditor decides that.');
    expect(user).toBe(
      [
        "<check>AWS-05 S3 buckets block public access and encrypt by default — criteria CC6.1, CC6.6</check>",
        `<observed>${JSON.stringify(input.result.observed)}</observed>`,
        "<resource>arn:aws:s3:::acme-public</resource>",
      ].join("\n"),
    );
    expect(explainAgent).toMatchObject({ id: "agent.explain", promptVersion: "1", tier: "fast", temperature: 0.2 });
  });

  it("refuses a malformed prompt file and an unknown placeholder", () => {
    expect(() => parsePromptFile("# SYSTEM\nx\n# USER\ny")).toThrow("front matter");
    expect(() => renderTemplate("{{test.nope}}", { test: {} })).toThrow("{{test.nope}}");
  });
});

describe("explainProblems", () => {
  it("accepts an explanation built only from observed values", () => {
    expect(explainProblems(input, good)).toEqual([]);
  });

  it.each([
    ["a quoted value", { what_we_saw: 'blockPublicPolicy is "true"' }, '"true"'],
    ["a field that doesn't exist", { what_we_saw: "versioningEnabled is false." }, '"versioningEnabled"'],
    ["a number that doesn't exist", { headline: "Bucket has 3 public objects" }, '"3"'],
    ["a single-quoted value", { what_we_saw: "defaultEncryption='AES256'." }, '"AES256"'],
  ])("catches %s", (_, change, flagged) => {
    const problems = explainProblems(input, { ...good, ...change });
    expect(problems.join(" ")).toContain(`${flagged} isn't in the observed JSON`);
  });

  it("catches criteria ids in the headline and any compliance verdict", () => {
    expect(explainProblems(input, { ...good, headline: "CC6.1 failure on bucket" })).toContain("headline must not contain criteria ids.");
    expect(explainProblems(input, { ...good, why_it_matters: "You are not SOC 2 compliant until this is fixed." }).join(" ")).toContain("only an auditor decides");
  });

  it("makes the headline admit an unreadable resource instead of guessing its setting", () => {
    const unreadable: ExplainInput = { ...input, result: { resourceRef: "arn:aws:guardduty:eu-west-1:1:account", observed: { region: "eu-west-1", unreadable: "AccessDeniedException" } } };
    const base = { ...good, what_we_saw: 'unreadable is "AccessDeniedException" in eu-west-1.' };
    expect(explainProblems(unreadable, { ...base, headline: "GuardDuty not enabled in eu-west-1" }).join(" ")).toContain("couldn't read this resource");
    expect(explainProblems(unreadable, { ...base, headline: "Couldn't check GuardDuty in eu-west-1" })).toEqual([]);
    expect(explainProblems(unreadable, { ...base, headline: "AccessDeniedException prevents GuardDuty status check" })).toEqual([]);
  });

  it("allows part of an observed value, like the date of a timestamp", () => {
    const since: ExplainInput = { ...input, result: { resourceRef: "github:acme/api", observed: { since: "2026-09-18T08:00:00.000Z", merged: 2 } } };
    expect(explainProblems(since, { ...good, headline: "PR merged without approval", what_we_saw: "Since 2026-09-18 we saw merged:2." })).toEqual([]);
    expect(explainProblems(since, { ...good, headline: "PR merged without approval", what_we_saw: "Since 2026-09-19 we saw merged:2." }).join(" ")).toContain('"19"');
  });

  it("doesn't count an array index as an invented number", () => {
    const keys: ExplainInput = { ...input, result: { resourceRef: "arn:aws:iam::1:user/bob", observed: { activeKeys: [{ ageDays: 346 }], maxAgeDays: 90 } } };
    expect(explainProblems(keys, { ...good, headline: "Access key is 346 days old", what_we_saw: "activeKeys[0] shows ageDays = 346 while maxAgeDays is 90." })).toEqual([]);
  });
});

describe("skills", () => {
  it("composes skill modules into the system prompt and the version", () => {
    const prompt = parsePromptFile("---\nagent: agent.x\nversion: 2\nskills: a, b\n---\n# SYSTEM\nDo the thing.\n# USER\n{{x}}");
    expect(prompt.skills).toEqual(["a", "b"]);
    const skill = (name: string) => parseSkillFile(`---\nskill: ${name}\nversion: 1\n---\nRules of ${name}.`);
    const composed = composePrompt(prompt, [skill("a"), skill("b")]);
    expect(composed.version).toBe("2+a@1+b@1");
    expect(composed.system).toBe("Do the thing.\n\n## Skill: a\nRules of a.\n\n## Skill: b\nRules of b.");
    expect(composePrompt({ ...prompt, skills: [] }, [])).toEqual({ ...prompt, skills: [] });
    expect(() => parseSkillFile("no front matter")).toThrow("front matter");
  });
});
