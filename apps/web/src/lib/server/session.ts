import {
  getOrgAccess,
  isWithinAbsoluteLimit,
  requireRecentAuth as checkRecentAuth,
  revokeSession,
  type Org,
  type Role,
} from "@assay/auth";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { getAuth } from "./auth";
import { getGlobalDb } from "./auth";

export type SessionUser = { id: string; email: string; name: string; avatarUrl: string | null };
export type SignedIn = { user: SessionUser; session: { id: string; createdAt: Date; expiresAt: Date } };
export type OrgContext = SignedIn & { org: Org; role: Role };

export type OrgLookup =
  | { status: "unauthenticated" }
  | { status: "not_found" }
  | { status: "ok"; ctx: OrgContext };

/** The signed-in user, or null. Ends sessions older than the 30-day absolute limit. */
export async function readSession(requestHeaders: Headers): Promise<SignedIn | null> {
  const result = await getAuth().api.getSession({ headers: requestHeaders });
  if (!result) return null;
  const { session, user } = result;
  if (!isWithinAbsoluteLimit(session)) {
    await revokeSession(getGlobalDb(), session.id);
    return null;
  }
  return {
    user: { id: user.id, email: user.email, name: user.name, avatarUrl: user.image ?? null },
    session: { id: session.id, createdAt: session.createdAt, expiresAt: session.expiresAt },
  };
}

/** Org-scoped access for a request. Non-members and expired auditors get not_found. */
export async function resolveOrgContext(requestHeaders: Headers, slug: string): Promise<OrgLookup> {
  const signedIn = await readSession(requestHeaders);
  if (!signedIn) return { status: "unauthenticated" };
  const access = await getOrgAccess(getGlobalDb(), { userId: signedIn.user.id, slug });
  if (!access) return { status: "not_found" };
  return { status: "ok", ctx: { ...signedIn, org: access.org, role: access.role } };
}

/** Server components: the signed-in user or a redirect to /sign-in. */
export async function requireSignedIn(nextPath: string): Promise<SignedIn> {
  const signedIn = await readSession(await headers());
  if (!signedIn) redirect(`/sign-in?next=${encodeURIComponent(nextPath)}`);
  return signedIn;
}

export async function getSignedIn(): Promise<SignedIn | null> {
  return readSession(await headers());
}

/**
 * Server components under /[org]/...: { user, org, role } or a 404 (never 403),
 * so a non-member cannot tell whether an org slug exists.
 */
export async function getSessionContext(slug: string, nextPath = `/${slug}`): Promise<OrgContext> {
  const lookup = await resolveOrgContext(await headers(), slug);
  if (lookup.status === "unauthenticated") redirect(`/sign-in?next=${encodeURIComponent(nextPath)}`);
  if (lookup.status === "not_found") notFound();
  return lookup.ctx;
}

/** Owner-only actions: throws reauth_required unless the user signed in within 10 minutes. */
export function requireRecentAuth(ctx: SignedIn, now: Date = new Date()): void {
  checkRecentAuth(ctx.session, now);
}
