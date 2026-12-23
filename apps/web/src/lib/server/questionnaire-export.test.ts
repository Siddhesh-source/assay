import { expect, it } from "vitest";
import { questionnaireCsv } from "./questionnaire-export";

it("exports answers with their sources, and never a live formula", () => {
  const cited = [
    { id: "P1", summary: "s", source: { kind: "policy", policyKey: "k", title: "Access Control Policy", version: 2, heading: "Authentication" } },
    { id: "T1", summary: "s", source: { kind: "test", testId: "GW-01", status: "pass", evidenceId: null, seq: "48" } },
  ];
  const csv = questionnaireCsv([
    { position: 1, question: '=HYPERLINK("http://x","y")', answer: "yes", body: "On, for everyone.", citations: cited },
    { position: 2, question: "Insurance?", answer: "partial", body: "Being arranged.", citations: [] },
  ]);
  expect(csv).toBe(
    '\uFEFFNo.,Question,Answer,Details,Source\r\n' +
      `1,"'=HYPERLINK(""http://x"",""y"")",Yes,"On, for everyone.","Access Control Policy v2, Authentication; Check GW-01, evidence #48"\r\n` +
      "2,Insurance?,Partially,Being arranged.,Answered by a person\r\n",
  );
});
