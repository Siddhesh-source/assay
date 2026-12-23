import { can } from "@assay/auth";
import { getPolicyAcceptance, getProfile, listPolicies } from "@assay/views";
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
  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-1">
        <h1 className="text-h1 font-semibold">Policies</h1>
        <p className="text-dense text-ink-muted">The standard SOC 2 policy set, drafted from what your systems actually do. The agent drafts; you edit and approve.</p>
      </header>
      <ProfileForm orgSlug={ctx.org.slug} profile={profile} canEdit={can(ctx.role, "org:update")} />
      <PoliciesView orgSlug={ctx.org.slug} policies={policies} acceptance={acceptance} canDraft={can(ctx.role, "document:create")} />
    </div>
  );
}
