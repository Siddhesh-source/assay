import { can } from "@assay/auth";
import { listQuestionnaires } from "@assay/views";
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
      <header className="flex flex-col gap-1">
        <h1 className="text-h1 font-semibold">Questionnaires</h1>
        <p className="text-dense text-ink-muted">Buyers&apos; security questions, answered from your approved policies, test results and earlier answers, with the source for each.</p>
      </header>
      {canCreate ? <NewQuestionnaire orgSlug={ctx.org.slug} /> : null}
      <QuestionnairesView orgSlug={ctx.org.slug} questionnaires={questionnaires} canCreate={canCreate} />
    </div>
  );
}
