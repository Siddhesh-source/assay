import { getPublicTrust } from "@assay/trust";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { TrustPage } from "../../../../components/trust/trust-page";

// Rendered on first visit, then served from cache: fast for buyers, and at most a minute behind the
// latest checks. Saving the settings drops the cached copy (api/v1/orgs/[org]/trust).
export const revalidate = 60;
export const generateStaticParams = () => [];

type Props = { params: Promise<{ slug: string }> };
const load = cache(getPublicTrust);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const trust = await load((await params).slug);
  return trust ? { title: { absolute: `Security at ${trust.name}` }, description: trust.intro || `How ${trust.name} keeps customer data safe, checked continuously.` } : {};
}

export default async function PublicTrustPage({ params }: Props) {
  const trust = await load((await params).slug);
  if (!trust) notFound();
  return <TrustPage trust={trust} />;
}
