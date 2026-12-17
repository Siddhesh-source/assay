import type { Role } from "@assay/auth/roles";

export const ROLE_LABEL: Record<Role, string> = {
  owner: "Owner",
  admin: "Admin",
  engineer: "Engineer",
  auditor: "Auditor",
};

export const ROLE_HINT: Record<Role, string> = {
  owner: "Everything, including deleting the organisation.",
  admin: "Connects systems and manages members. Cannot manage owners.",
  engineer: "Reads everything, runs tests and drafts fixes.",
  auditor: "Read-only, until the end date you set.",
};

const dateFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export function formatDate(value: Date | string | null): string {
  return value ? dateFormat.format(new Date(value)) : "—";
}

const dateTimeFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "UTC",
  timeZoneName: "short",
});

export function formatDateTime(value: Date | string | null): string {
  return value ? dateTimeFormat.format(new Date(value)) : "—";
}

/** yyyy-mm-dd for <input type="date">, in UTC. */
export function toDateInput(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** End of the chosen UTC day, as ISO, for access_expires_at. */
export function endOfDayIso(dateInput: string): string {
  return new Date(`${dateInput}T23:59:59.000Z`).toISOString();
}
