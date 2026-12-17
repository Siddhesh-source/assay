import type { GoogleSnapshot } from "@assay/connectors";
import type { ControlTest } from "../types";
import { isActive } from "./shared";

export const GW_02: ControlTest<GoogleSnapshot> = {
  id: "GW-02",
  version: 1,
  title: "No active account for a person marked as departed",
  criteria: ["CC6.2", "CC6.3"],
  severity: "high",
  connector: "google",
  fixable: false,
  // One result per departed person, matched on any of their addresses (primary or alias).
  run: (snap) =>
    (snap.departed ?? []).map((hash) => {
      const match = snap.users.find((u) => isActive(u) && u.emailHashes.includes(hash));
      const person = `departed:${hash.slice(0, 12)}`;
      return match
        ? { resourceRef: match.ref, status: "fail", observed: { departed: person, suspended: false, archived: false }, reason: `${match.ref} belongs to someone marked as departed and can still sign in.` }
        : { resourceRef: person, status: "pass", observed: { departed: person, activeAccount: null }, reason: `${person} has no active Google Workspace account.` };
    }),
};
