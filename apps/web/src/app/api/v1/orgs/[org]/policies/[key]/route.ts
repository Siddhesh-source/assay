import { AppError } from "@assay/auth";
import { getPolicy } from "@assay/views";
import { z } from "zod";
import { defineRoute } from "../../../../../../../lib/api/define-route";

const notFound = () => new AppError("not_found", "That policy doesn't exist in this organisation.");

/** One policy: its versions and one in full. Auditors see approved versions only. */
export const GET = defineRoute(
  { input: z.object({ version: z.coerce.number().int().min(1).optional() }), roles: ["owner", "admin", "engineer", "auditor"] },
  async ({ input, params, ctx }) => {
    const key = params.key ?? "";
    if (ctx.role !== "auditor") return (await getPolicy(ctx.org.id, key, input.version)) ?? Promise.reject(notFound());
    const latest = await getPolicy(ctx.org.id, key);
    if (!latest?.approvedVersion) throw notFound();
    const version = input.version ?? latest.approvedVersion;
    const detail = await getPolicy(ctx.org.id, key, version);
    if (!detail || detail.current?.status !== "approved") throw notFound();
    return { ...detail, versions: detail.versions.filter((v) => v.status === "approved") };
  },
);
