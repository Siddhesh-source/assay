import { PageHeader } from "@assay/ui";
import { getPolicy } from "@assay/views";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PolicyReadonly } from "../../../../../components/policies/policy-readonly";
import { formatDateTime } from "../../../../../lib/format";
import { getPortalContext } from "../../../../../lib/server/portal";

export const metadata: Metadata = { title: "Policy · Auditor portal" };

type Props = { params: Promise<{ org: string; key: string }> };

/** The approved version of one policy, read-only. Anything not approved is a 404 here. */
export default async function PortalPolicy({ params }: Props) {
  const { org, key } = await params;
  const ctx = await getPortalContext(org, `/policies/${key}`);
  const latest = await getPolicy(ctx.org.id, key);
  if (!latest?.approvedVersion) notFound();
  const detail = await getPolicy(ctx.org.id, key, latest.approvedVersion);
  const doc = detail?.current;
  if (!detail || doc?.status !== "approved") notFound();
  return (
    <>
      <PageHeader
        title={detail.template.title}
        back={
          <Link prefetch={false} href={`/audit/${ctx.org.slug}/policies`} className="hover:text-ink">
            Back to policies
          </Link>
        }
        meta={
          <p className="text-dense text-ink-muted" data-testid="portal-policy-approval">
            Version {doc.version}, approved {doc.approvedAt ? formatDateTime(doc.approvedAt) : ""}
            {doc.approvedBy ? ` by ${doc.approvedBy}` : ""}. Covers {detail.template.criteria.join(", ")}.
          </p>
        }
      />
      <PolicyReadonly doc={doc} evidenceBase={`/audit/${ctx.org.slug}/evidence`} />
    </>
  );
}
