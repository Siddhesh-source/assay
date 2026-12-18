import { can } from "@assay/auth";
import { getPolicy } from "@assay/views";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PolicyEditor } from "../../../../components/policies/policy-editor";
import { getSessionContext } from "../../../../lib/server/session";

type Props = { params: Promise<{ org: string; key: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { key } = await params;
  return { title: key.replaceAll("-", " ").replace(/^./, (c) => c.toUpperCase()) };
}

export default async function PolicyPage({ params, searchParams }: Props) {
  const { org, key } = await params;
  const ctx = await getSessionContext(org);
  const v = Number((await searchParams).v);
  const detail = await getPolicy(ctx.org.id, key, Number.isInteger(v) && v > 0 ? v : undefined);
  if (!detail) notFound();
  return (
    // A new version or a version switch is a new editor: drop unsaved edits of the old one.
    <PolicyEditor key={detail.current ? `${detail.current.version}:${detail.current.status}` : "none"} orgSlug={ctx.org.slug} detail={detail} canEdit={can(ctx.role, "document:create")} canApprove={can(ctx.role, "document:approve")} />
  );
}
