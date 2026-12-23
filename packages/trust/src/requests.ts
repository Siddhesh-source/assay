import { AppError } from "@assay/auth";
import { findOrgBySlug, newId, reportRequests, trustPages, withTenant } from "@assay/db";
import { and, desc, eq, gt } from "drizzle-orm";
import { z } from "zod";

export const ReportRequestInput = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
  company: z.string().trim().min(1).max(120),
  message: z.string().trim().max(1000).default(""),
  /** A field people never see. Bots fill it in. */
  website: z.string().max(500).default(""),
});
export type ReportRequestInput = z.infer<typeof ReportRequestInput>;

const HOUR = 3_600_000;
const MAX_PER_HOUR = 20;

/**
 * A stranger asks for the report. Returns the new request's id, or null when there is nothing new to
 * tell the org about: a bot, or the same address again within a day. The visitor sees the same
 * thanks either way.
 */
export async function requestReport(slug: string, input: ReportRequestInput, now: Date = new Date()): Promise<{ orgId: string; id: string } | null> {
  const org = await findOrgBySlug(slug);
  const notHere = () => new AppError("not_found", "This page doesn't take requests.");
  if (!org) throw notHere();
  const { website, ...request } = input;
  return withTenant(org.id, async (tx) => {
    // The lock makes the counts below hold when requests arrive together.
    const [page] = await tx.select().from(trustPages).where(eq(trustPages.orgId, org.id)).for("update");
    if (!page?.published || !page.acceptRequests) throw notHere();
    if (website) return null;
    const since = (ms: number) => gt(reportRequests.createdAt, new Date(now.getTime() - ms));
    if ((await tx.$count(reportRequests, and(eq(reportRequests.email, request.email), since(24 * HOUR)))) > 0) return null;
    if ((await tx.$count(reportRequests, since(HOUR))) >= MAX_PER_HOUR) throw new AppError("rate_limited", "Too many requests right now. Try again in an hour.");
    const id = newId();
    await tx.insert(reportRequests).values({ id, orgId: org.id, ...request, createdAt: now });
    return { orgId: org.id, id };
  });
}

export type ReportRequest = { id: string; name: string; email: string; company: string; message: string; createdAt: string };

export async function listReportRequests(orgId: string, limit = 50): Promise<ReportRequest[]> {
  const rows = await withTenant(orgId, (tx) => tx.select().from(reportRequests).orderBy(desc(reportRequests.createdAt)).limit(limit));
  return rows.map(({ id, name, email, company, message, createdAt }) => ({ id, name, email, company, message, createdAt: createdAt.toISOString() }));
}
