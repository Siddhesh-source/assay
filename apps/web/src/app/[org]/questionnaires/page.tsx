import { can } from "@assay/auth";
import { listQuestionnaires } from "@assay/views";
import { PageHeader } from "@assay/ui";
import type { Metadata } from "next";
import { NewQuestionnaire } from "../../../components/questionnaires/new-questionnaire";
import { QuestionnairesView } from "../../../components/questionnaires/questionnaires-view";
import { getSessionContext } from "../../../lib/server/session";

export const metadata: Metadata = { title: "Questionnaires" };

export default async function QuestionnairesPage({ params }: { params: Promise<{ org: string }> }) {
  const { org } = await params;
  const ctx = await getSessionContext(org);
  const questionnaires = await listQuestionnaires(ctx.org.id);
  const canCreate = can(ctx.role, "document:create");
  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Questionnaires" description="Buyers' security questions, answered from your approved policies, test results and earlier answers, with the source for each." />
      {questionnaires.length > 0 ? <QuestionnairesView orgSlug={ctx.org.slug} questionnaires={questionnaires} canCreate={canCreate} /> : null}
      {canCreate ? <NewQuestionnaire orgSlug={ctx.org.slug} /> : null}
      {questionnaires.length === 0 ? <QuestionnairesView orgSlug={ctx.org.slug} questionnaires={questionnaires} canCreate={canCreate} /> : null}
    </div>
  );
}
