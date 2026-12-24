import { can } from "@assay/auth";
import { getPolicyAcceptance, getProfile, listPolicies } from "@assay/views";
import { PageHeader } from "@assay/ui";
import type { Metadata } from "next";
import { PoliciesView } from "../../../components/policies/policies-view";
import { ProfileForm } from "../../../components/policies/profile-form";
import { getSessionContext } from "../../../lib/server/session";

export const metadata: Metadata = { title: "Policies" };

type Props = { params: Promise<{ org: string }> };

export default async function PoliciesPage({ params }: Props) {
  const { org } = await params;
  const ctx = await getSessionContext(org);
  const [policies, profile, acceptance] = await Promise.all([listPolicies(ctx.org.id), getProfile(ctx.org.id), getPolicyAcceptance(ctx.org.id, ctx.user.id)]);
  // The facts drafts cite come first until something is drafted; after that, the policies do.
  const started = policies.some((p) => p.status !== "not_drafted");
  const form = <ProfileForm orgSlug={ctx.org.slug} profile={profile} canEdit={can(ctx.role, "org:update")} />;
  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Policies" description="The standard SOC 2 policy set, drafted from what your systems actually do. The agent drafts; you edit and approve." />
      {started ? null : form}
      <PoliciesView orgSlug={ctx.org.slug} policies={policies} acceptance={acceptance} canDraft={can(ctx.role, "document:create")} />
      {started ? form : null}
    </div>
  );
}
