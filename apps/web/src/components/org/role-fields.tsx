"use client";

import { AUDITOR_MAX_ACCESS_DAYS, canAssignRole, ROLES, type Role } from "@assay/auth/roles";
import { Field, Input, Select } from "@assay/ui";
import { ROLE_HINT, ROLE_LABEL, toDateInput } from "../../lib/format";

type Props = {
  idPrefix: string;
  viewerRole: Role;
  role: Role;
  onRoleChange: (role: Role) => void;
  accessUntil: string;
  onAccessUntilChange: (value: string) => void;
  accessError?: string | null;
  disabled?: boolean;
};

/** Role picker; auditors also need an end date (TDD: auditor access always expires). */
export function RoleFields({ idPrefix, viewerRole, role, onRoleChange, accessUntil, onAccessUntilChange, accessError, disabled }: Props) {
  const today = new Date();
  const min = toDateInput(new Date(today.getTime() + 864e5));
  const max = toDateInput(new Date(today.getTime() + AUDITOR_MAX_ACCESS_DAYS * 864e5));
  return (
    <>
      <Field id={`${idPrefix}-role`} label="Role" hint={ROLE_HINT[role]}>
        <Select value={role} onChange={(e) => onRoleChange(e.target.value as Role)} disabled={disabled}>
          {ROLES.filter((r) => canAssignRole(viewerRole, r)).map((r) => (
            <option key={r} value={r}>
              {ROLE_LABEL[r]}
            </option>
          ))}
        </Select>
      </Field>
      {role === "auditor" ? (
        <Field
          id={`${idPrefix}-access`}
          label="Access ends"
          hint={`Access stops at the end of this day (UTC). Up to ${AUDITOR_MAX_ACCESS_DAYS} days.`}
          error={accessError}
        >
          <Input type="date" min={min} max={max} value={accessUntil} onChange={(e) => onAccessUntilChange(e.target.value)} disabled={disabled} />
        </Field>
      ) : null}
    </>
  );
}

export function defaultAccessUntil(): string {
  return toDateInput(new Date(Date.now() + 30 * 864e5));
}
