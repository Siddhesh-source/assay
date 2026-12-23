import { describe, expect, it, vi } from "vitest";
import { isTimeZone, localClock } from "./clock";
import { chainHeadMessage, connectedMessage, digestMessage, driftMessage, reportRequestMessage, type AlertFinding } from "./messages";
import { postToSlack, SlackRejected, SlackWebhookUrl } from "./slack";

const HOOK = `https://hooks.slack.com/services/${["T00000000", "B00000000", "X".repeat(24)].join("/")}`;
const BASE = "https://assay.example/acme";
const finding = (over: Partial<AlertFinding> = {}): AlertFinding => ({ id: "f1", testId: "AWS-05", title: "S3 is private", resourceRef: "arn:aws:s3:::logs", severity: "high", status: "open", ...over });

describe("SlackWebhookUrl", () => {
  it("takes Slack's webhook address, trimmed", () => expect(SlackWebhookUrl.parse(` ${HOOK}\n`)).toBe(HOOK));
  it.each([
    "http://hooks.slack.com/services/T0/B0/x",
    "https://hooks.slack.com.evil.example/services/T0/B0/x",
    "https://hooks.slack.com@169.254.169.254/services/T0/B0/x",
    "https://hooks.slack.com:8443/services/T0/B0/x",
    "https://hooks.slack.com/services/T0/B0/../../x",
    "https://hooks.slack.com/services/T0/B0/x?to=1",
    "https://localhost/services/T0/B0/x",
  ])("refuses %s", (url) => expect(SlackWebhookUrl.safeParse(url).success).toBe(false));
});

describe("postToSlack", () => {
  const answering = (status: number) => vi.fn<typeof fetch>(async () => new Response("x", { status }));
  it("posts the text as JSON and never follows a redirect", async () => {
    const fetcher = answering(200);
    await postToSlack(fetcher, HOOK, "hi");
    expect(fetcher).toHaveBeenCalledWith(HOOK, expect.objectContaining({ method: "POST", redirect: "error", body: '{"text":"hi","unfurl_links":false}' }));
  });
  it.each([403, 404, 410])("%i is final", async (status) => {
    await expect(postToSlack(answering(status), HOOK, "hi")).rejects.toBeInstanceOf(SlackRejected);
  });
  it.each([429, 500, 503])("%i is worth a retry", async (status) => {
    await expect(postToSlack(answering(status), HOOK, "hi")).rejects.not.toBeInstanceOf(SlackRejected);
  });
  it("never puts the URL in an error", async () => {
    const fetcher = vi.fn<typeof fetch>().mockRejectedValue(new Error(`connect failed ${HOOK}`));
    await expect(postToSlack(fetcher, HOOK, "hi")).rejects.toThrow(/^Slack couldn't be reached\.$/);
  });
});

describe("messages", () => {
  it("splits drift into failing and resolved, worst first, each linked", () => {
    expect(driftMessage(BASE, [finding({ id: "f2", severity: "low", testId: "GH-01" }), finding({ severity: "critical" }), finding({ id: "f3", status: "resolved" })])).toBe(
      [
        "*2 checks started failing*",
        "• *critical* <https://assay.example/acme/findings?f=f1|AWS-05 S3 is private>: `arn:aws:s3:::logs`",
        "• *low* <https://assay.example/acme/findings?f=f2|GH-01 S3 is private>: `arn:aws:s3:::logs`",
        "*1 finding resolved*",
        "• *high* <https://assay.example/acme/findings?f=f3|AWS-05 S3 is private>: `arn:aws:s3:::logs`",
      ].join("\n"),
    );
    expect(driftMessage(BASE, [finding({ status: "accepted_risk" })])).toBeNull();
    expect(driftMessage(null, [finding()])).not.toContain("http");
  });

  it("caps a long list", () => {
    const text = driftMessage(BASE, Array.from({ length: 13 }, (_, i) => finding({ id: `f${i}` }))) ?? "";
    expect(text.match(/^•/gm)).toHaveLength(10);
    expect(text).toContain("<https://assay.example/acme/findings|and 3 more>");
  });

  it("escapes customer text, so it can't mention a channel or fake a link", () => {
    const evil = "<!channel> & <https://evil.example|click>`\n*hi*";
    for (const text of [driftMessage(BASE, [finding({ resourceRef: evil })]) ?? "", digestMessage(BASE, evil, { open: [], policiesPending: 0 }), connectedMessage(BASE, evil), reportRequestMessage(BASE, { name: evil, company: evil })]) {
      expect(text).not.toMatch(/<!|<https:\/\/evil/);
      expect(text).toContain("&lt;!channel&gt; &amp;");
    }
  });

  it("nudges about policies by count, and says when a week was quiet", () => {
    expect(digestMessage(BASE, "Acme", { open: [], policiesPending: 0 })).toBe("*Your week in Assay: Acme*\nNo open findings.");
    expect(digestMessage(BASE, "Acme", { open: [finding()], policiesPending: 1 })).toContain("1 person hasn't accepted every current policy yet. <https://assay.example/acme/policies|Read and accept them>.");
    expect(chainHeadMessage({ date: "2026-12-22", seq: "42", hash: "ab" })).toBe("Evidence chain head for 2026-12-22: record 42, `ab`");
  });
});

describe("localClock", () => {
  it.each([
    ["Asia/Kolkata", "2026-12-21T03:30:00Z", { date: "2026-12-21", weekday: 1, hour: 9 }],
    ["Pacific/Kiritimati", "2026-12-20T19:00:00Z", { date: "2026-12-21", weekday: 1, hour: 9 }],
    ["Pacific/Pago_Pago", "2026-12-21T20:00:00Z", { date: "2026-12-21", weekday: 1, hour: 9 }],
    ["America/New_York", "2026-07-06T13:00:00Z", { date: "2026-07-06", weekday: 1, hour: 9 }],
    ["UTC", "2026-12-21T00:00:00Z", { date: "2026-12-21", weekday: 1, hour: 0 }],
  ])("%s at %s", (zone, at, expected) => expect(localClock(new Date(at), zone)).toEqual(expected));
  it("knows a zone from a typo", () => expect([isTimeZone("Asia/Kolkata"), isTimeZone("Mars/Base")]).toEqual([true, false]));
});
