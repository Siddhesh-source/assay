// @vitest-environment node
import { verifySentence } from "@assay/ai";
import { describe, expect, it } from "vitest";
import { SAMPLE_CLAIMS, SAMPLE_EVIDENCE } from "./sample-draft";

const input = { policy: { outline: [] }, company: { stack: ["AWS", "GitHub"] }, evidence: SAMPLE_EVIDENCE.map((e) => ({ ...e, source: { kind: "profile" as const } })) };

describe("the landing page's sample draft", () => {
  it.each(SAMPLE_CLAIMS.map((c) => [c.sentence.text, c] as const))("shows what the real checker does: %s", (_text, claim) => {
    const problems = verifySentence(input, claim.sentence, "s0.0");
    expect(problems.length > 0).toBe(claim.codeStops);
    expect(claim.steps.some((s) => s.who === "Code" && s.stops)).toBe(claim.codeStops);
  });

  it("blames the detail the checker blames", () => {
    const said = SAMPLE_CLAIMS.flatMap((c) => verifySentence(input, c.sentence, "s0.0")).map((p) => p.message);
    expect(said[0]).toContain("eu-west-1");
    expect(said[1]).toContain("within 24 hours");
  });
});
