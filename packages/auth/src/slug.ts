import { z } from "zod";

/** Top-level paths an org slug must never shadow (/[org]/...). */
export const RESERVED_SLUGS: ReadonlySet<string> = new Set([
  "api", "app", "admin", "auth", "assets", "design", "docs", "help", "invite", "invites",
  "new", "onboarding", "ops", "settings", "sign-in", "sign-out", "sign-up", "static", "status", "trust", "www",
]);

export const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export const slugSchema = z
  .string()
  .min(3, "Use at least 3 characters.")
  .max(40, "Use 40 characters or fewer.")
  .regex(SLUG_PATTERN, "Use lowercase letters, numbers and single hyphens.")
  .refine((s) => !RESERVED_SLUGS.has(s), "That address is reserved.");

export const orgNameSchema = z.string().trim().min(1, "Give your organisation a name.").max(80, "Use 80 characters or fewer.");

/** "Acme, Inc." → "acme-inc". May return a string shorter than 3 characters. */
export function suggestSlug(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/g, "");
}
