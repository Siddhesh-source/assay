import { can } from "@assay/auth";
import { getTrustSettings, listReportRequests } from "@assay/trust";
import { Card } from "@assay/ui";
import type { Metadata } from "next";
import { ReportRequests } from "../../../../components/trust/report-requests";
import { TrustSettingsForm } from "../../../../components/trust/trust-settings";
import { getSessionContext } from "../../../../lib/server/session";

export const metadata: Metadata = { title: "Trust page" };

export default async function TrustSettingsPage({ params }: { params: Promise<{ org: string }> }) {
  const { org } = await params;
  const ctx = await getSessionContext(org, `/${org}/settings/trust`);
  const canEdit = can(ctx.role, "org:update");
  const settings = await getTrustSettings(ctx.org.id);
  // Buyers' names and addresses: only for the people who answer them.
  const requests = canEdit ? await listReportRequests(ctx.org.id) : [];
  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-1">
        <h1 className="text-h1 font-semibold">Trust page</h1>
        <p className="text-dense text-ink-muted">A public page that shows buyers your live security posture. You choose what is on it.</p>
      </header>
      {canEdit ? (
        <>
          <TrustSettingsForm orgSlug={ctx.org.slug} orgName={ctx.org.name} saved={settings} />
          <ReportRequests requests={requests} />
        </>
      ) : (
        <Card className="px-6 py-5 text-body text-ink-muted">{settings.published ? `The page is public at /trust/${ctx.org.slug}.` : "The page isn't public."} An owner or admin manages it.</Card>
      )}
    </div>
  );
}
