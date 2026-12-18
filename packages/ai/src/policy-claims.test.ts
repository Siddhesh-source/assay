import { describe, expect, it } from "vitest";
import { PolicySentence, renderBody, renderClaims, renderSentence } from "./policy-claims";

const s = (raw: Record<string, unknown>) => PolicySentence.parse(raw);

describe("PolicySentence", () => {
  it("moves citations and confirm markers the model left in the text into their fields", () => {
    expect(s({ kind: "fact", text: "Backups are on [E4, E2].", cites: ["E4"], quote: " RDS automated backups on " })).toEqual({
      kind: "fact",
      text: "Backups are on.",
      cites: ["E4", "E2"],
      quote: "RDS automated backups on",
      question: undefined,
      bullet: false,
    });
    expect(s({ kind: "rule", text: "Restores are tested [OWNER TO CONFIRM: how often?]" })).toMatchObject({ kind: "question", text: "Restores are tested", question: "how often?" });
    expect(s({ kind: "question", text: "Who reviews access?", cites: null, quote: null })).toMatchObject({ text: "", question: "Who reviews access?", cites: [] });
  });
});

describe("rendering", () => {
  it("puts citations and questions before the full stop, and lists bullets", () => {
    expect(renderSentence(s({ kind: "fact", text: "Backups are kept for 14 days.", cites: ["E4"], quote: "x" }))).toBe("Backups are kept for 14 days [E4].");
    expect(renderSentence(s({ kind: "question", text: "We test restores", question: "How often?" }))).toBe("We test restores [OWNER TO CONFIRM: How often?].");
    expect(renderSentence(s({ kind: "question", text: "", question: "Who owns this?" }))).toBe("[OWNER TO CONFIRM: Who owns this?]");
    expect(renderSentence(s({ kind: "rule", text: "We check backups" }))).toBe("We check backups.");
    const body = renderBody([
      s({ kind: "rule", text: "We review access." }),
      s({ kind: "rule", text: "We remove leavers." }),
      s({ kind: "fact", text: "Root has MFA", cites: ["E2"], quote: "x", bullet: true }),
      s({ kind: "question", text: "Keys are rotated", question: "How often?", bullet: true }),
      s({ kind: "rule", text: "Exceptions are recorded." }),
    ]);
    expect(body).toBe("We review access. We remove leavers.\n\n- Root has MFA [E2].\n- Keys are rotated [OWNER TO CONFIRM: How often?].\n\nExceptions are recorded.");
  });

  it("collects each open question once", () => {
    const q = s({ kind: "question", text: "", question: "Who owns this?" });
    const rendered = renderClaims({ title: "T", sections: [{ heading: "A", sentences: [q] }, { heading: "B", sentences: [q] }] });
    expect(rendered.open_questions).toEqual(["Who owns this?"]);
  });
});
