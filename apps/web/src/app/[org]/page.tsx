import { redirect } from "next/navigation";

type Props = { params: Promise<{ org: string }> };

/** The overview lands in T10; members is the only screen so far. */
export default async function OrgHome({ params }: Props) {
  const { org } = await params;
  redirect(`/${org}/settings/members`);
}
