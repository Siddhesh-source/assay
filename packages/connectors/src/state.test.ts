import { describe, expect, it } from "vitest";
import { readState, signState } from "./state";

const now = new Date("2026-12-17T08:00:00Z");
const input = { purpose: "github-install", orgId: "0192f1e0-0000-7000-8000-000000000001", slug: "acme", userId: "u1" };

describe("connect state", () => {
  it("round-trips within 15 minutes", () => {
    const token = signState("secret", input, now);
    expect(readState("secret", "github-install", token, new Date(now.getTime() + 14 * 60_000))).toMatchObject(input);
  });

  it("rejects an expired, re-purposed, re-signed or edited state", () => {
    const token = signState("secret", input, now);
    expect(readState("secret", "github-install", token, new Date(now.getTime() + 16 * 60_000))).toBeNull();
    expect(readState("secret", "google-consent", token, now)).toBeNull();
    expect(readState("other", "github-install", token, now)).toBeNull();
    const [body = "", mac] = token.split(".");
    const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(body, "base64url").toString()), orgId: "0192f1e0-0000-7000-8000-000000000009" })).toString("base64url");
    expect(readState("secret", "github-install", `${forged}.${mac}`, now)).toBeNull();
    expect(readState("secret", "github-install", "garbage", now)).toBeNull();
  });
});
