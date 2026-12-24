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

/** "just now", "12 minutes ago", "3 hours ago", "2 days ago". */
export function formatRelative(value: Date | string, now: Date = new Date()): string {
  const minutes = Math.round((now.getTime() - new Date(value).getTime()) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? "" : "s"} ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? "" : "s"} ago`;
}

/** An ARN as "service resource" ("rds db:legacy"); anything else as it is. Show the full value in a title. */
export function resourceLabel(ref: string): string {
  const [arn, , service, , account, ...rest] = ref.split(":");
  if (arn !== "arn" || !service) return ref;
  return `${service} ${rest.join(":") || account || ""}`.trim();
}
