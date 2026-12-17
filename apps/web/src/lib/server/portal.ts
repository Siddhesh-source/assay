import { recordAuditorRequest } from "@assay/auth";
import { redirect } from "next/navigation";
import type { OrgContext } from "./session";
import { getSessionContext } from "./session";

type Query = Record<string, string | string[] | undefined>;

/**
 * Every /audit/[org] page: auditors, plus owners and admins previewing. Engineers go back to the
 * app; non-members and expired auditors get a 404. An auditor's page view is put on the audit
 * trail (TDD "Auditor access"), the same as their API requests.
 */
export async function getPortalContext(slug: string, page: string, query: Query = {}): Promise<OrgContext> {
  const path = `/audit/${slug}${page}`;
  const ctx = await getSessionContext(slug, path);
  if (ctx.role === "engineer") redirect(`/${ctx.org.slug}`);
  if (ctx.role === "auditor") {
    const flat = Object.fromEntries(Object.entries(query).flatMap(([k, v]) => (v === undefined ? [] : [[k, Array.isArray(v) ? v.join(",") : v]])));
    await recordAuditorRequest(ctx.org.id, ctx.user.id, { method: "GET", path, query: flat });
  }
  return ctx;
}
