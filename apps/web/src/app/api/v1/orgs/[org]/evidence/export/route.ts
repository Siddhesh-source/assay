import { AppError, writeAudit } from "@assay/auth";
import { withTenant } from "@assay/db";
import { exportEvidence, listChainHeads, MAX_EXPORT_RECORDS } from "@assay/views";
import { z } from "zod";
import { defineRoute } from "../../../../../../../lib/api/define-route";
import { evidenceCsv, evidencePdf } from "../../../../../../../lib/server/evidence-export";

export const dynamic = "force-dynamic";

const Input = z
  .object({ format: z.enum(["csv", "pdf"]), from: z.iso.date(), to: z.iso.date() })
  .refine((v) => v.from <= v.to, { message: "from must be on or before to", path: ["from"] });

/** A date range of evidence as CSV or PDF (TDD "Auditor portal"). Every export is audited. */
export const GET = defineRoute({ input: Input, roles: ["owner", "admin", "engineer", "auditor"] }, async ({ input, ctx }) => {
  const { records, truncated } = await exportEvidence(ctx.org.id, { from: input.from, to: input.to });
  if (truncated) {
    throw new AppError("invalid_input", `That range holds more than ${MAX_EXPORT_RECORDS.toLocaleString("en-US")} records. Export a shorter range.`);
  }
  await withTenant(ctx.org.id, (tx) =>
    writeAudit(tx, { orgId: ctx.org.id, actorUserId: ctx.user.id, action: "evidence.exported", targetType: "evidence", targetId: `${input.from}..${input.to}`, details: { format: input.format, from: input.from, to: input.to, records: records.length } }),
  );

  const name = `assay-evidence-${ctx.org.slug}-${input.from}-to-${input.to}.${input.format}`;
  const headers = { "content-disposition": `attachment; filename="${name}"`, "cache-control": "no-store" };
  if (input.format === "csv") return new Response(evidenceCsv(records), { headers: { ...headers, "content-type": "text/csv; charset=utf-8" } });
  const heads = await listChainHeads(ctx.org.id, { from: input.from, to: input.to }, 400);
  const pdf = await evidencePdf({ orgName: ctx.org.name, from: input.from, to: input.to, records, heads: [...heads].reverse(), generatedBy: ctx.user.email, generatedAt: new Date() });
  return new Response(new Blob([new Uint8Array(pdf)], { type: "application/pdf" }), { headers: { ...headers, "content-type": "application/pdf" } });
});
