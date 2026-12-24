import type { Metadata } from "next";
import { requireSignedIn } from "../../../lib/server/session";
import { CreateOrgForm } from "./create-org-form";

export const metadata: Metadata = { title: "Create your organisation" };

export default async function CreateOrgPage() {
  const { user } = await requireSignedIn("/onboarding/org");
  return (
    <main className="flex min-h-dvh items-center justify-center bg-bg px-6 py-16">
      <div className="flex w-full max-w-120 flex-col gap-6">
        <div className="flex flex-col gap-2">
          <p className="text-dense text-ink-muted">Signed in as {user.email}</p>
          <h1 className="font-display text-h1 font-semibold">Create your organisation</h1>
          <p className="text-body text-ink-muted">
            This is where your controls, evidence and team live. You&apos;ll be its owner.
          </p>
        </div>
        <CreateOrgForm />
      </div>
    </main>
  );
}
