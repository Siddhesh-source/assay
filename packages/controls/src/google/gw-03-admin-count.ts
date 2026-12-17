import type { GoogleSnapshot } from "@assay/connectors";
import type { ControlTest } from "../types";
import { isActive } from "./shared";

const MAX_ADMINS = 3;

export const GW_03: ControlTest<GoogleSnapshot> = {
  id: "GW-03",
  version: 1,
  title: "Admin roles held by at most 3 people",
  criteria: ["CC6.3"],
  severity: "medium",
  connector: "google",
  fixable: false,
  run: (snap) => {
    const admins = snap.users.filter((u) => isActive(u) && (u.isAdmin || u.isDelegatedAdmin)).map((u) => u.ref);
    return [
      {
        resourceRef: `google:customer/${snap.customerId}`,
        status: admins.length <= MAX_ADMINS ? "pass" : "fail",
        observed: { admins, maxAdmins: MAX_ADMINS },
        reason:
          admins.length <= MAX_ADMINS
            ? `${admins.length} active account${admins.length === 1 ? " holds" : "s hold"} an admin role.`
            : `${admins.length} active accounts hold an admin role; keep it to ${MAX_ADMINS} or fewer.`,
      },
    ];
  },
};
