import { can } from "@assay/auth";
import { getQuestionnaire } from "@assay/views";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { QuestionnaireReview } from "../../../../components/questionnaires/questionnaire-review";
import { getSessionContext } from "../../../../lib/server/session";

export const metadata: Metadata = { title: "Questionnaire" };

export default async function QuestionnairePage({ params }: { params: Promise<{ org: string; id: string }> }) {
  const { org, id } = await params;
  const ctx = await getSessionContext(org);
  const detail = await getQuestionnaire(ctx.org.id, id);
  if (!detail) notFound();
  return <QuestionnaireReview orgSlug={ctx.org.slug} detail={detail} canReview={can(ctx.role, "document:approve")} />;
}
