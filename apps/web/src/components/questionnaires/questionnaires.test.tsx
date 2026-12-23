import type { AnswerRow, QuestionnaireDetail } from "@assay/views";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const router = { push: vi.fn(), refresh: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));
const { NewQuestionnaire } = await import("./new-questionnaire");
const { QuestionnaireReview } = await import("./questionnaire-review");
const { QuestionnairesView } = await import("./questionnaires-view");

const fetchMock = vi.fn<typeof fetch>();
beforeEach(() => {
  router.push.mockReset();
  router.refresh.mockReset();
  fetchMock.mockReset().mockImplementation(async () => Response.json({ id: "d1" }));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());
const sent = () => fetchMock.mock.calls.map(([url, init]) => [url, JSON.parse(String(init?.body)) as unknown]);

const answer = (position: number, over: Partial<AnswerRow> = {}): AnswerRow => ({
  id: `a${position}`, position, question: `Question ${position}?`, status: "ready", answer: "yes", body: "MFA is on.", confidence: 0.9, reviewReason: null, author: "agent", reviewedBy: null, reviewedAt: null,
  citations: [{ id: "P1", summary: "s", source: { kind: "policy", policyKey: "access-control", title: "Access Control Policy", version: 2, heading: "Authentication" } }],
  ...over,
});
const detail = (answers: AnswerRow[], over: Partial<QuestionnaireDetail> = {}): QuestionnaireDetail => {
  const n = (s: AnswerRow["status"]) => answers.filter((a) => a.status === s).length;
  return { id: "d1", title: "Globex", status: "draft", error: null, createdAt: "2026-12-20T00:00:00Z", total: answers.length, counts: { pending: n("pending"), needs_review: n("needs_review"), ready: n("ready"), approved: n("approved") }, answers, ...over };
};
const unsure = answer(2, { status: "needs_review", reviewReason: "The agent's confidence is 50%, under the 70% needed." });
const unknown = answer(3, { status: "needs_review", answer: "unknown", body: "No record.", citations: [], reviewReason: "The sources don't settle this question." });

describe("QuestionnaireReview", () => {
  it("opens on what needs a person, says why, and offers no export yet", () => {
    render(<QuestionnaireReview orgSlug="acme" detail={detail([answer(1), unsure, unknown])} canReview />);
    expect(screen.queryByTestId("question-1")).toBeNull();
    expect(screen.getByTestId("question-2").textContent).toContain("confidence is 50%");
    expect(screen.queryByRole("link", { name: "Export CSV" })).toBeNull();
    // An unknown can be answered, never just accepted.
    expect(within(screen.getByTestId("question-3")).queryByRole("button", { name: /Accept/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "All (3)" }));
    expect(screen.getAllByRole("link", { name: "Access Control Policy v2, Authentication" })[0]?.getAttribute("href")).toBe("/acme/policies/access-control?v=2");
  });

  it("accepts an answer as it is, or saves a person's own", async () => {
    render(<QuestionnaireReview orgSlug="acme" detail={detail([unsure, unknown])} canReview />);
    fireEvent.click(screen.getByRole("button", { name: "Accept answer 2" }));
    await vi.waitFor(() => expect(router.refresh).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole("button", { name: "Answer question 3" }));
    fireEvent.change(screen.getByLabelText("Answer"), { target: { value: "no" } });
    fireEvent.change(screen.getByLabelText("Details"), { target: { value: "None so far. " } });
    fireEvent.click(screen.getByRole("button", { name: "Save and approve" }));
    await vi.waitFor(() => expect(router.refresh).toHaveBeenCalledTimes(2));
    expect(sent()).toEqual([
      ["/api/v1/orgs/acme/questionnaires/d1/answers/a2", { answer: "yes", body: "MFA is on." }],
      ["/api/v1/orgs/acme/questionnaires/d1/answers/a3", { answer: "no", body: "None so far." }],
    ]);
  });

  it("exports once everything is settled, and is read-only for engineers", () => {
    render(<QuestionnaireReview orgSlug="acme" detail={detail([answer(1), answer(2, { status: "approved", reviewedBy: "neha@example.com" })])} canReview={false} />);
    expect(screen.getByRole("link", { name: "Export CSV" }).getAttribute("href")).toBe("/api/v1/orgs/acme/questionnaires/d1/export");
    expect(screen.queryByRole("button", { name: /Accept|Edit/ })).toBeNull();
    expect(screen.getByText("Accepted by neha@example.com")).toBeTruthy();
  });

  it("offers to resume a stopped run and shows a refusal", async () => {
    fetchMock.mockResolvedValue(Response.json({ error: { code: "forbidden", message: "Not you.", requestId: "r" } }, { status: 403 }));
    render(<QuestionnaireReview orgSlug="acme" detail={detail([answer(1, { status: "pending" })], { status: "failed", error: "The model couldn't be reached." })} canReview />);
    fireEvent.click(screen.getByRole("button", { name: "Resume" }));
    expect(await screen.findByText("Not you.")).toBeTruthy();
  });
});

describe("importing", () => {
  it("sends pasted questions as text and an uploaded file as CSV, named after the file", async () => {
    const { unmount } = render(<NewQuestionnaire orgSlug="acme" />);
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Globex" } });
    fireEvent.change(screen.getByLabelText("Questions"), { target: { value: "MFA?" } });
    fireEvent.click(screen.getByRole("button", { name: "Answer with AI" }));
    await vi.waitFor(() => expect(router.push).toHaveBeenCalledWith("/acme/questionnaires/d1"));
    unmount();
    render(<NewQuestionnaire orgSlug="acme" />);
    const file = Object.assign(new File([], "initech.csv"), { text: async () => "Question\nMFA?" });
    fireEvent.change(screen.getByLabelText("Or upload a CSV"), { target: { files: [file] } });
    expect(await screen.findByText("Using initech.csv instead.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Answer with AI" }));
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(sent().map(([, body]) => body)).toEqual([
      { kind: "questionnaire", title: "Globex", format: "text", content: "MFA?" },
      { kind: "questionnaire", title: "initech", format: "csv", content: "Question\nMFA?" },
    ]);
  });

  it("lists where each stands, or how to begin", () => {
    const { rerender } = render(<QuestionnairesView orgSlug="acme" questionnaires={[]} canCreate />);
    expect(screen.getByText("No questionnaires yet.")).toBeTruthy();
    rerender(<QuestionnairesView orgSlug="acme" canCreate questionnaires={[detail([unsure]), detail([answer(1)], { id: "d2", title: "Initech" })]} />);
    expect(screen.getByText("1 to review")).toBeTruthy();
    expect(screen.getByText("Ready to export")).toBeTruthy();
  });
});
