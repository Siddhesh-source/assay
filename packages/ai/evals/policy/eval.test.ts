import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { createFakeProvider, type FakeReply } from "../../src/fake";
import { EvalCase, inputFor, runPolicyEval } from "./eval";

const cases = z.array(EvalCase).parse(JSON.parse(readFileSync(fileURLToPath(new URL("./cases.json", import.meta.url)), "utf8")));

/** A scripted writer that cites the profile in every section, and a judge that agrees: the eval's plumbing, not a model. */
const scripted = (c: (typeof cases)[number]): FakeReply => (req) => {
  const input = inputFor(c);
  if (req.system.startsWith("You check sentences")) {
    const ids = [...(req.messages[0]?.content ?? "").matchAll(/<claim id="([^"]+)"/g)].map((m) => m[1]);
    return JSON.stringify({ verdicts: ids.map((id) => ({ id, verdict: "supported", reason: "" })) });
  }
  const profile = input.evidence[0];
  return JSON.stringify({
    title: input.policy.title,
    sections: input.policy.outline.map((heading) => ({
      heading,
      sentences: [
        { kind: "fact", text: "This policy covers our whole company", cites: [profile?.id], quote: "Company profile entered by the owner" },
        { kind: "question", text: "Someone owns this section", question: `Who owns "${heading}"?` },
      ],
    })),
  });
};

describe("runPolicyEval", () => {
  it("builds every case's input like the worker, runs the pipeline per tier, and scores it", async () => {
    expect(cases).toHaveLength(10);
    const providers = new Map(cases.map((c) => [c.id, createFakeProvider(Array.from({ length: 4 }, () => scripted(c)))]));
    const tiers: string[] = [];
    const report = await runPolicyEval(cases, (c, tier) => (tiers.push(tier), providers.get(c.id) ?? createFakeProvider([])));
    expect(report).toMatchObject({ cases: 10, drafted: 10, cleanFirstPass: 10, fallbackRate: 0, judgedAll: true, requests: 20, passed: true });
    expect(new Set(tiers)).toEqual(new Set(["careful", "check"]));
    for (const r of report.results) expect(r.cited).toBe(1);
  });
});
