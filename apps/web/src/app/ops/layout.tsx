import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { isStaff } from "../../lib/server/ops";
import { getSignedIn } from "../../lib/server/session";

/**
 * Staff gate. It lives in the layout, outside loading.tsx's Suspense boundary, so a refusal is a
 * real 404 status rather than a streamed 200 with not-found content.
 */
export default async function OpsLayout({ children }: { children: ReactNode }) {
  const signedIn = await getSignedIn();
  if (!signedIn || !isStaff(signedIn.user.email)) notFound();
  return (
    <main className="min-h-dvh bg-bg">
      <div className="mx-auto w-full max-w-280 px-6 py-10">{children}</div>
    </main>
  );
}
