"use client";

import { Alert, Button } from "@assay/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, ApiError } from "../../../../lib/client/api";
import { authClient } from "../../../../lib/client/auth-client";

export function AcceptInvite({ token }: { token: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function accept() {
    setBusy(true);
    setError(null);
    try {
      const { orgSlug } = await api<{ orgSlug: string }>("/api/v1/invites/accept", { method: "POST", body: { token } });
      router.push(`/${orgSlug}/settings/members`);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Something went wrong. Try again.");
      setBusy(false);
      router.refresh();
    }
  }

  return (
    <>
      {error ? <Alert tone="critical">{error}</Alert> : null}
      <Button variant="primary" onClick={accept} disabled={busy}>
        {busy ? "Joining…" : "Accept invite"}
      </Button>
    </>
  );
}

export function SwitchAccount({ next }: { next: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      variant="primary"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        await authClient.signOut();
        router.push(`/sign-in?next=${encodeURIComponent(next)}`);
      }}
    >
      {busy ? "Signing out…" : "Sign out and switch account"}
    </Button>
  );
}
