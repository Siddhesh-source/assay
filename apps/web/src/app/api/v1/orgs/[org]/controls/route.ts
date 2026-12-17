import { getReadiness } from "@assay/views";
import { z } from "zod";
import { defineRoute } from "../../../../../../lib/api/define-route";

/** Readiness, control families with their 14-day trend, and the most urgent finding. */
export const GET = defineRoute({ input: z.object({}), roles: ["owner", "admin", "engineer", "auditor"] }, async ({ ctx }) => getReadiness(ctx.org.id));
