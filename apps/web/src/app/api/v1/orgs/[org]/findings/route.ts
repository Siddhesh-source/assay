import { FINDING_STATUSES, listFindings, SEVERITIES } from "@assay/views";
import { z } from "zod";
import { defineRoute } from "../../../../../../lib/api/define-route";

/** Query strings are flat, so severity is comma-separated: ?severity=critical,high */
const Input = z.object({
  status: z.enum(["active", "all", ...FINDING_STATUSES]).optional(),
  severity: z
    .string()
    .max(40)
    .transform((v) => v.split(",").filter(Boolean))
    .pipe(z.array(z.enum(SEVERITIES)))
    .optional(),
  test: z.string().regex(/^[A-Z]{2,3}-\d{2}$/).optional(),
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(200).optional(),
});

/** Findings, most severe first, paged by cursor. */
export const GET = defineRoute({ input: Input, roles: ["owner", "admin", "engineer", "auditor"] }, async ({ input, ctx }) => listFindings(ctx.org.id, input));
