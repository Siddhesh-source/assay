import { redirect } from "next/navigation";

type Props = { params: Promise<{ org: string }> };

/** An org's home is its overview. */
export default async function OrgHome({ params }: Props) {
  const { org } = await params;
  redirect(`/${org}/overview`);
}
