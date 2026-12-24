"use client";

import type { Role } from "@assay/auth/roles";
import { Alert, Button, Drawer, DrawerContent, DrawerTrigger, Field, Input } from "@assay/ui";
import { UserPlus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { api, ApiError } from "../../lib/client/api";
import { endOfDayIso } from "../../lib/format";
import { ActionError } from "./action-error";
import { defaultAccessUntil, RoleFields } from "./role-fields";

type Props = { orgSlug: string; viewerRole: Role };

export function InviteDrawer({ orgSlug, viewerRole }: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("engineer");
  const [accessUntil, setAccessUntil] = useState(defaultAccessUntil);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  function reset() {
    setEmail("");
    setRole("engineer");
    setAccessUntil(defaultAccessUntil());
    setEmailError(null);
    setError(null);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const value = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
      setEmailError("Enter a valid email address.");
      return;
    }
    setEmailError(null);
    setSending(true);
    try {
      await api(`/api/v1/orgs/${orgSlug}/invites`, {
        method: "POST",
        body: { email: value, role, ...(role === "auditor" ? { accessExpiresAt: endOfDayIso(accessUntil) } : {}) },
      });
      setSentTo(value);
      reset();
      router.refresh();
    } catch (e) {
      setError(e instanceof ApiError ? e : new ApiError("internal", "Something went wrong. Try again.", null, 500));
    } finally {
      setSending(false);
    }
  }

  return (
    <Drawer
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) {
          reset();
          setSentTo(null);
        }
      }}
    >
      <DrawerTrigger asChild>
        <Button variant="primary">
          <UserPlus strokeWidth={1.5} />
          Invite people
        </Button>
      </DrawerTrigger>
      <DrawerContent
        title="Invite people"
        description="They get an email link that works for 7 days, once, for that address only."
        footer={
          <div className="flex justify-end gap-2">
            <Button type="submit" form="invite-form" variant="primary" disabled={sending}>
              {sending ? "Sending…" : "Send invite"}
            </Button>
          </div>
        }
      >
        <form id="invite-form" onSubmit={submit} noValidate className="flex flex-col gap-5">
          {sentTo ? <Alert tone="success">Invite sent to {sentTo}. Invite someone else, or close this panel.</Alert> : null}
          {error ? <ActionError error={error} /> : null}
          <Field id="invite-email" label="Email" error={emailError}>
            <Input type="email" autoComplete="off" placeholder="name@company.com" value={email} onChange={(e) => setEmail(e.target.value)} disabled={sending} />
          </Field>
          <RoleFields
            idPrefix="invite"
            viewerRole={viewerRole}
            role={role}
            onRoleChange={setRole}
            accessUntil={accessUntil}
            onAccessUntilChange={setAccessUntil}
            accessError={error?.code === "expiry_required" || error?.code === "expiry_invalid" ? error.message : null}
            disabled={sending}
          />
        </form>
      </DrawerContent>
    </Drawer>
  );
}
