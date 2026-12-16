import { describe, expect, it } from "vitest";
import { AppError } from "./errors";
import { isWithinAbsoluteLimit, requireRecentAuth, SESSION_ABSOLUTE_SECONDS, SESSION_IDLE_SECONDS } from "./session-policy";

const now = new Date("2026-12-17T12:00:00Z");
const ago = (seconds: number) => new Date(now.getTime() - seconds * 1000);

describe("session policy", () => {
  it("uses a 12-hour idle timeout and a 30-day absolute limit", () => {
    expect(SESSION_IDLE_SECONDS).toBe(43_200);
    expect(SESSION_ABSOLUTE_SECONDS).toBe(2_592_000);
  });

  it("ends sessions 30 days after sign-in", () => {
    expect(isWithinAbsoluteLimit({ createdAt: ago(29 * 86_400) }, now)).toBe(true);
    expect(isWithinAbsoluteLimit({ createdAt: ago(30 * 86_400) }, now)).toBe(false);
  });

  it("requireRecentAuth allows a sign-in within 10 minutes", () => {
    expect(() => requireRecentAuth({ createdAt: ago(9 * 60) }, now)).not.toThrow();
  });

  it("requireRecentAuth asks for re-authentication after 10 minutes", () => {
    try {
      requireRecentAuth({ createdAt: ago(11 * 60) }, now);
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(AppError);
      expect((error as AppError).code).toBe("reauth_required");
      expect((error as AppError).status).toBe(401);
    }
  });
});
