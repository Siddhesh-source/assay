import type { GoogleUser } from "@assay/connectors";

/** Suspended and archived accounts can't sign in, so sign-in tests don't apply to them. */
export const isActive = (u: GoogleUser) => !u.suspended && !u.archived;

export const inactive = (u: GoogleUser) => ({
  resourceRef: u.ref,
  status: "not_applicable" as const,
  observed: { suspended: u.suspended, archived: u.archived },
  reason: `${u.ref} is ${u.suspended ? "suspended" : "archived"}, so it can't sign in.`,
});
