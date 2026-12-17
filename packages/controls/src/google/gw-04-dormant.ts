import type { GoogleSnapshot } from "@assay/connectors";
import type { ControlTest } from "../types";
import { inactive, isActive } from "./shared";

const MAX_IDLE_DAYS = 90;

export const GW_04: ControlTest<GoogleSnapshot> = {
  id: "GW-04",
  version: 1,
  title: "No active account unused for 90 days",
  criteria: ["CC6.2"],
  severity: "medium",
  connector: "google",
  fixable: false,
  run: (snap) => {
    const now = Date.parse(snap.takenAt);
    return snap.users.map((u) => {
      if (!isActive(u)) return inactive(u);
      // Never signed in: idle since the account was created.
      const since = u.lastLoginAt ?? u.createdAt;
      const idleDays = Math.floor((now - Date.parse(since)) / 86_400_000);
      return {
        resourceRef: u.ref,
        status: idleDays > MAX_IDLE_DAYS ? "fail" : "pass",
        observed: { lastLoginAt: u.lastLoginAt, createdAt: u.createdAt, idleDays, maxIdleDays: MAX_IDLE_DAYS },
        reason:
          idleDays <= MAX_IDLE_DAYS
            ? `${u.ref} signed in within the last ${MAX_IDLE_DAYS} days.`
            : u.lastLoginAt
              ? `${u.ref} hasn't signed in for ${idleDays} days but is still active; suspend it if it's no longer needed.`
              : `${u.ref} was created ${idleDays} days ago and has never signed in.`,
      };
    });
  },
};
