"use client";

import { Alert, Button } from "@assay/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { ApiError } from "../../lib/client/api";
import { authClient } from "../../lib/client/auth-client";

/** Why an action failed. When it needs a recent sign-in, the way to get one, ending back on this page. */
export function ActionError({ error }: { error: ApiError }) {
  const router = useRouter();
  const [leaving, setLeaving] = useState(false);
  if (error.code !== "reauth_required") return <Alert tone="critical">{error.message}</Alert>;

  async function signInAgain() {
    setLeaving(true);
    const here = `${window.location.pathname}${window.location.search}`;
    try {
      await authClient.signOut();
    } finally {
      router.push(`/sign-in?next=${encodeURIComponent(here)}`);
    }
  }

  return (
    <Alert tone="info">
      <span className="flex flex-col items-start gap-3">
        Changing who has access needs a sign-in from the last 10 minutes. Sign in again to confirm it&apos;s you; you&apos;ll come back to this page.
        <Button type="button" size="sm" variant="secondary" onClick={signInAgain} disabled={leaving}>
          {leaving ? "Signing out…" : "Sign in again"}
        </Button>
      </span>
    </Alert>
  );
}
