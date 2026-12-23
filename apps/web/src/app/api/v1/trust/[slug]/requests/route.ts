import { sendJob } from "@assay/db/queue";
import { ReportRequestInput, requestReport } from "@assay/trust";
import { defineRoute } from "../../../../../../lib/api/define-route";
import { getQueueClient } from "../../../../../../lib/server/ops";

/** Public: a buyer asks for the report. Says the same thing whether or not the request was new. */
export const POST = defineRoute({ input: ReportRequestInput, roles: "public" }, async ({ input, params }) => {
  const saved = await requestReport(params.slug ?? "", input);
  if (saved) {
    // The request is already in Assay: a queue hiccup only costs the Slack message.
    await getQueueClient()
      .then((boss) => sendJob(boss, "notify.event", { orgId: saved.orgId, kind: "report-request", ref: saved.id }))
      .catch((error: unknown) => console.error("report request alert not queued", error instanceof Error ? error.message : "unknown"));
  }
  return { ok: true };
});
