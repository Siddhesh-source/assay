import type { GoogleSnapshot } from "@assay/connectors";
import type { ControlTest } from "../types";
import { inactive, isActive } from "./shared";

export const GW_01: ControlTest<GoogleSnapshot> = {
  id: "GW-01",
  version: 1,
  title: "Every active user has 2-step verification",
  criteria: ["CC6.1"],
  severity: "high",
  connector: "google",
  fixable: false,
  run: (snap) =>
    snap.users.map((u) => {
      if (!isActive(u)) return inactive(u);
      return {
        resourceRef: u.ref,
        status: u.enrolledIn2Sv ? "pass" : "fail",
        observed: { enrolledIn2Sv: u.enrolledIn2Sv, enforcedIn2Sv: u.enforcedIn2Sv },
        reason: u.enrolledIn2Sv ? `${u.ref} signs in with 2-step verification.` : `${u.ref} can sign in to Google Workspace with a password alone.`,
      };
    }),
};
