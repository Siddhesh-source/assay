import { createHash } from "node:crypto";
import type { Fetch } from "../github/client";
import { GoogleSnapshot } from "./snapshot-schema";

/** sha256(org salt || lowercased email). Same input in the departed list, so the two compare. */
export function emailHash(orgId: string, email: string): string {
  const salt = createHash("sha256").update(`assay:email-salt:${orgId}`).digest();
  return createHash("sha256").update(salt).update(email.trim().toLowerCase()).digest("hex");
}

type RawUser = {
  primaryEmail: string;
  aliases?: string[];
  isAdmin?: boolean;
  isDelegatedAdmin?: boolean;
  suspended?: boolean;
  archived?: boolean;
  isEnrolledIn2Sv?: boolean;
  isEnforcedIn2Sv?: boolean;
  lastLoginTime?: string;
  creationTime: string;
  customerId?: string;
};

const DIRECTORY = "https://admin.googleapis.com/admin/directory/v1/users";
/** Google reports "never signed in" as the epoch. */
const NEVER = Date.parse("1970-01-01T00:00:00Z");

async function page(fetchFn: Fetch, accessToken: string, query: Record<string, string>) {
  const res = await fetchFn(`${DIRECTORY}?${new URLSearchParams({ customer: "my_customer", ...query })}`, { headers: { authorization: `Bearer ${accessToken}`, accept: "application/json" } });
  if (!res.ok) throw new Error(`Google's directory returned ${res.status}.`);
  return (await res.json()) as { users?: RawUser[]; nextPageToken?: string };
}

/** The Workspace customer id, from a one-user page (no extra scope needed). */
export async function googleCustomerId(fetchFn: Fetch, accessToken: string): Promise<string> {
  const first = await page(fetchFn, accessToken, { maxResults: "1" });
  const id = first.users?.[0]?.customerId;
  if (!id) throw new Error("Google returned no Workspace customer for this account.");
  return id;
}

/** A pure read of every user's sign-in security state. Addresses leave this function only hashed. */
export async function snapshotGoogle(input: { fetch: Fetch; accessToken: string; orgId: string; customerId: string; departed: string[] | null; now: Date }): Promise<GoogleSnapshot> {
  const users: GoogleSnapshot["users"] = [];
  let pageToken: string | undefined;
  do {
    const res = await page(input.fetch, input.accessToken, { maxResults: "500", projection: "basic", ...(pageToken ? { pageToken } : {}) });
    for (const u of res.users ?? []) {
      const hashes = [u.primaryEmail, ...(u.aliases ?? [])].map((e) => emailHash(input.orgId, e));
      const last = u.lastLoginTime ? Date.parse(u.lastLoginTime) : NEVER;
      users.push({
        ref: `user:${(hashes[0] ?? "").slice(0, 12)}`,
        emailHashes: hashes,
        isAdmin: u.isAdmin ?? false,
        isDelegatedAdmin: u.isDelegatedAdmin ?? false,
        suspended: u.suspended ?? false,
        archived: u.archived ?? false,
        enrolledIn2Sv: u.isEnrolledIn2Sv ?? false,
        enforcedIn2Sv: u.isEnforcedIn2Sv ?? false,
        lastLoginAt: last > NEVER ? new Date(last).toISOString() : null,
        createdAt: new Date(u.creationTime).toISOString(),
      });
    }
    pageToken = res.nextPageToken;
  } while (pageToken);
  users.sort((a, b) => a.ref.localeCompare(b.ref));
  return GoogleSnapshot.parse({ version: 1, takenAt: input.now.toISOString(), customerId: input.customerId, users, departed: input.departed, unreadable: [] });
}
