import { AppError } from "./errors";

/** Idle timeout: a session unused for 12 hours expires (sliding). */
export const SESSION_IDLE_SECONDS = 12 * 60 * 60;
/** How often an active session's expiry slides forward. */
export const SESSION_REFRESH_SECONDS = 5 * 60;
/** Absolute limit: 30 days after sign-in, whatever the activity. */
export const SESSION_ABSOLUTE_SECONDS = 30 * 24 * 60 * 60;
/** Owner-only actions need a sign-in within this window. */
export const RECENT_AUTH_SECONDS = 10 * 60;

type SessionTimes = { createdAt: Date };

export function isWithinAbsoluteLimit(session: SessionTimes, now: Date = new Date()): boolean {
  return now.getTime() - session.createdAt.getTime() < SESSION_ABSOLUTE_SECONDS * 1000;
}

/**
 * Throws reauth_required unless the user signed in within the last 10 minutes.
 * Signing in again creates a new session, so createdAt is the last authentication.
 */
export function requireRecentAuth(session: SessionTimes, now: Date = new Date()): void {
  if (now.getTime() - session.createdAt.getTime() > RECENT_AUTH_SECONDS * 1000) {
    throw new AppError("reauth_required", "Sign in again to confirm it's you, then retry.");
  }
}
