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
      <header className="flex flex-col gap-1">
        <Link prefetch={false} href={`/audit/${ctx.org.slug}/policies`} className="text-dense text-ink-muted hover:text-ink">
          ← Policies
        </Link>
        <h1 className="text-h1 font-semibold">{detail.template.title}</h1>
        <p className="text-dense text-ink-muted tabular-nums" data-testid="portal-policy-approval">
          Version {doc.version}, approved {doc.approvedAt ? formatDateTime(doc.approvedAt) : ""}
          {doc.approvedBy ? ` by ${doc.approvedBy}` : ""} · <span className="font-mono text-mono">{detail.template.criteria.join(" ")}</span>
        </p>
      </header>
      <PolicyReadonly doc={doc} evidenceBase={`/audit/${ctx.org.slug}/evidence`} />
    </>
  );
}
