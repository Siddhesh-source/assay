import { EvidenceFilters, listEvidence } from "@assay/views";
import { defineRoute } from "../../../../../../lib/api/define-route";

/** Ledger records, newest first: filter by criterion, test and date range; page with ?before=<seq>. */
export const GET = defineRoute({ input: EvidenceFilters, roles: ["owner", "admin", "engineer", "auditor"] }, async ({ input, ctx }) => listEvidence(ctx.org.id, input));
