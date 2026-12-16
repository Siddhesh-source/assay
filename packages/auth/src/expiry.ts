import { AppError } from "./errors";
import { AUDITOR_MAX_ACCESS_DAYS, type Role } from "./roles";

const DAY_MS = 24 * 60 * 60 * 1000;

/** Auditors need an expiry in the next 180 days; everyone else has none. */
export function resolveAccessExpiry(role: Role, accessExpiresAt: Date | null | undefined, now: Date): Date | null {
  if (role !== "auditor") return null;
  if (!accessExpiresAt) throw new AppError("expiry_required", "Auditors need an access end date.");
  if (accessExpiresAt.getTime() <= now.getTime()) throw new AppError("expiry_invalid", "Pick an end date in the future.");
  if (accessExpiresAt.getTime() > now.getTime() + AUDITOR_MAX_ACCESS_DAYS * DAY_MS) {
    throw new AppError("expiry_invalid", `Auditor access can last at most ${AUDITOR_MAX_ACCESS_DAYS} days.`);
  }
  return accessExpiresAt;
}
