import { z } from "zod";

const isoDate = z.iso.datetime({ offset: true });

/** No addresses: each user is known by salted hashes of their primary email and aliases (TDD). */
export const GoogleUser = z.object({
  ref: z.string(),
  emailHashes: z.array(z.string().regex(/^[0-9a-f]{64}$/)).min(1),
  isAdmin: z.boolean(),
  isDelegatedAdmin: z.boolean(),
  suspended: z.boolean(),
  archived: z.boolean(),
  enrolledIn2Sv: z.boolean(),
  enforcedIn2Sv: z.boolean(),
  /** null: never signed in. */
  lastLoginAt: isoDate.nullable(),
  createdAt: isoDate,
});
export type GoogleUser = z.infer<typeof GoogleUser>;

export const GoogleSnapshot = z.object({
  version: z.literal(1),
  takenAt: isoDate,
  customerId: z.string(),
  users: z.array(GoogleUser),
  /** Salted hashes of people the org marked as departed (entered in Assay). null: no list yet. */
  departed: z.array(z.string().regex(/^[0-9a-f]{64}$/)).nullable(),
  unreadable: z.array(z.object({ scope: z.string(), status: z.number().int() })),
});
export type GoogleSnapshot = z.infer<typeof GoogleSnapshot>;
