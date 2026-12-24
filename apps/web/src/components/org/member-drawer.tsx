"use client";

import type { Role } from "@assay/auth/roles";
import { Alert, Button, Drawer, DrawerContent } from "@assay/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, ApiError } from "../../lib/client/api";
import { endOfDayIso, toDateInput } from "../../lib/format";
import { ActionError } from "./action-error";
import { defaultAccessUntil, RoleFields } from "./role-fields";
import type { MemberRow, Viewer } from "./types";

type Props = { orgSlug: string; viewer: Viewer; member: MemberRow | null; onClose: () => void };

/** Change one member's role or remove them. Keyed by member, so state resets per person. */
export function MemberDrawer({ orgSlug, viewer, member, onClose }: Props) {
  return (
    <Drawer open={member !== null} onOpenChange={(open) => (open ? undefined : onClose())}>
      {member ? <MemberDrawerBody key={member.userId} orgSlug={orgSlug} viewer={viewer} member={member} onClose={onClose} /> : null}
    </Drawer>
  );
}

function MemberDrawerBody({ orgSlug, viewer, member, onClose }: Props & { member: MemberRow }) {
  const router = useRouter();
  const [role, setRole] = useState<Role>(member.role);
  const [accessUntil, setAccessUntil] = useState(
    member.accessExpiresAt ? toDateInput(new Date(member.accessExpiresAt)) : defaultAccessUntil(),
  );
  const [busy, setBusy] = useState<"save" | "remove" | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const isSelf = member.userId === viewer.userId;
  const path = `/api/v1/orgs/${orgSlug}/members/${member.userId}`;

  async function run(kind: "save" | "remove") {
    setError(null);
    setBusy(kind);
    try {
      if (kind === "save") {
        await api(path, {
          method: "PATCH",
          body: { role, ...(role === "auditor" ? { accessExpiresAt: endOfDayIso(accessUntil) } : {}) },
        });
      } else {
        await api(path, { method: "DELETE" });
      }
      onClose();
      router.refresh();
    } catch (e) {
      setError(e instanceof ApiError ? e : new ApiError("internal", "Something went wrong. Try again.", null, 500));
      setBusy(null);
    }
  }

  const unchanged =
    role === member.role &&
    (role !== "auditor" || (member.accessExpiresAt !== null && toDateInput(new Date(member.accessExpiresAt)) === accessUntil));

  return (
    <DrawerContent
      title={member.name || member.email}
      description={member.email}
      footer={
        <div className="flex items-center justify-between gap-2">
          {confirmRemove ? (
            <div className="flex items-center gap-2">
              <Button variant="secondary" className="text-critical" onClick={() => run("remove")} disabled={busy !== null}>
                {busy === "remove" ? "Removing…" : isSelf ? "Yes, leave" : "Yes, remove"}
              </Button>
              <Button variant="ghost" onClick={() => setConfirmRemove(false)} disabled={busy !== null}>
                Cancel
              </Button>
            </div>
          ) : (
            <Button variant="ghost" className="text-critical" onClick={() => setConfirmRemove(true)} disabled={busy !== null}>
              {isSelf ? "Leave organisation" : "Remove from organisation"}
            </Button>
          )}
          <Button variant="primary" onClick={() => run("save")} disabled={busy !== null || unchanged}>
            {busy === "save" ? "Saving…" : "Save role"}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-5">
        {error ? <ActionError error={error} /> : null}
        {confirmRemove ? (
          <Alert tone="info">
            {isSelf
              ? "You'll lose access to this organisation straight away."
              : `${member.name || member.email} loses access straight away. Their past actions stay in the audit log.`}
          </Alert>
        ) : null}
        <RoleFields
          idPrefix="member"
          viewerRole={viewer.role}
          role={role}
          onRoleChange={setRole}
          accessUntil={accessUntil}
          onAccessUntilChange={setAccessUntil}
          accessError={error?.code === "expiry_required" || error?.code === "expiry_invalid" ? error.message : null}
          disabled={busy !== null}
        />
      </div>
    </DrawerContent>
  );
}
