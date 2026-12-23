import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { TrustPage } from "../../../../components/trust/trust-page";
import { loadPublicTrust } from "../../../../lib/server/public-trust";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const trust = await loadPublicTrust((await params).slug);
  return trust ? { title: { absolute: `Security at ${trust.name}` }, description: trust.intro || `How ${trust.name} keeps customer data safe, checked continuously.` } : {};
}

export default async function PublicTrustPage({ params }: Props) {
  const trust = await loadPublicTrust((await params).slug);
  if (!trust) notFound();
  return <TrustPage trust={trust} />;
}
