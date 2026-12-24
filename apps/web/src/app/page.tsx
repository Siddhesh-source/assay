import { listUserOrgs } from "@assay/auth";
import { CATALOGUE, FAILING_HEADLINES } from "@assay/views";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createHash } from "node:crypto";
import { chainHashes } from "../components/landing/chain";
import { LandingPage } from "../components/landing/landing-page";
import { SAMPLE_GENESIS, SAMPLE_RECORDS } from "../components/landing/sample";
import { getGlobalDb } from "../lib/server/auth";
import { getSignedIn } from "../lib/server/session";

export const metadata: Metadata = {
  title: { absolute: "Assay: know what your auditor will find" },
  description: "Assay reads your cloud, code and account settings, tests them against SOC 2 and drafts the fix for what fails. You approve every change.",
};

/** Visitors see what Assay is; signed-in people go to their first org, or create one. */
export default async function HomePage() {
  const signedIn = await getSignedIn();
  if (!signedIn) {
    const hashes = await chainHashes(SAMPLE_RECORDS, SAMPLE_GENESIS, (text) => createHash("sha256").update(text).digest("hex"));
    return <LandingPage tests={[...CATALOGUE.values()]} headlines={FAILING_HEADLINES} hashes={hashes} />;
  }
  const [first] = await listUserOrgs(getGlobalDb(), signedIn.user.id);
  redirect(first ? `/${first.org.slug}/overview` : "/onboarding/org");
}
