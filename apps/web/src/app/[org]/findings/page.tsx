import { can } from "@assay/auth";
import { getFinding, listFindings } from "@assay/views";
import type { Metadata } from "next";
import { FindingsView } from "../../../components/findings/findings-view";
import { parseFindingsParams } from "../../../lib/findings-params";
import { getSessionContext } from "../../../lib/server/session";
import { getEvidenceStorage } from "../../../lib/server/storage";

export const metadata: Metadata = { title: "Findings" };

type Props = { params: Promise<{ org: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

const PAGE = 100;

export default async function FindingsPage({ params, searchParams }: Props) {
  const { org } = await params;
  const ctx = await getSessionContext(org);
  const p = parseFindingsParams(await searchParams);
  const [list, detail] = await Promise.all([
    listFindings(ctx.org.id, { status: p.status, severity: p.severity, limit: PAGE }),
    p.f ? getFinding(ctx.org.id, p.f, getEvidenceStorage()) : null,
  ]);
  return (
    <FindingsView
      // A new filter is a new list: reset the selection.
      key={`${p.status}:${p.severity.join(",")}`}
      orgSlug={ctx.org.slug}
      findings={list.findings}
      more={list.nextCursor !== null}
      params={p}
      detail={detail}
      canFix={can(ctx.role, "remediation:create")}
    />
  );
}
