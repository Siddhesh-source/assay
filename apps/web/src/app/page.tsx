import { listUserOrgs } from "@assay/auth";
import { redirect } from "next/navigation";
import { getGlobalDb } from "../lib/server/auth";
import { requireSignedIn } from "../lib/server/session";

/** Send people where they belong: their first org, or org creation. */
export default async function HomePage() {
  const { user } = await requireSignedIn("/");
  const [first] = await listUserOrgs(getGlobalDb(), user.id);
  redirect(first ? `/${first.org.slug}/settings/members` : "/onboarding/org");
}
