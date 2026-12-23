import { exportQuestionnaire } from "@assay/documents";
import { z } from "zod";
import { defineRoute } from "../../../../../../../../lib/api/define-route";
import { questionnaireCsv } from "../../../../../../../../lib/server/questionnaire-export";

export const dynamic = "force-dynamic";

/** The finished questionnaire as CSV. 409 while any answer still needs a person. Audited. */
export const GET = defineRoute({ input: z.object({}), roles: ["owner", "admin", "engineer"] }, async ({ params, ctx }) => {
  const { title, answers } = await exportQuestionnaire({ orgId: ctx.org.id, actor: { userId: ctx.user.id, role: ctx.role }, documentId: params.id ?? "" });
  const name = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "questionnaire";
  return new Response(questionnaireCsv(answers), {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${name}.csv"`, "cache-control": "no-store" },
  });
});
