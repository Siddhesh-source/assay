import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { enabledProviders } from "../../../lib/server/auth";
import { getSignedIn } from "../../../lib/server/session";
import { safeNextPath } from "../../../lib/safe-next";
import { SignInCard } from "./sign-in-card";

export const metadata: Metadata = { title: "Sign in" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function SignInPage({ searchParams }: Props) {
  const params = await searchParams;
  const next = safeNextPath(params.next);
  if (await getSignedIn()) redirect(next);
  const error = typeof params.error === "string" ? params.error : null;
  return <SignInCard next={next} providers={enabledProviders()} initialError={error} />;
}
