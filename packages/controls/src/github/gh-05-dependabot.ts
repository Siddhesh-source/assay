import type { GitHubSnapshot } from "@assay/connectors";
import type { ControlTest } from "../types";
import { archived, repoRef } from "./shared";

const MAX_OPEN_DAYS = 30;

export const GH_05: ControlTest<GitHubSnapshot> = {
  id: "GH-05",
  version: 1,
  title: "Dependabot alerts enabled; no critical alert open over 30 days",
  criteria: ["CC7.1"],
  severity: "high",
  connector: "github",
  fixable: true,
  run: (snap) => {
    const now = Date.parse(snap.takenAt);
    return snap.repos.map((r) => {
      if (r.archived) return archived(r);
      const stale = (r.openCriticalAlerts ?? [])
        .map((a) => ({ number: a.number, openDays: Math.floor((now - Date.parse(a.createdAt)) / 86_400_000) }))
        .filter((a) => a.openDays > MAX_OPEN_DAYS);
      const observed = { dependabotAlerts: r.dependabotAlerts, staleCriticalAlerts: stale, maxOpenDays: MAX_OPEN_DAYS };
      const fail = (reason: string) => ({ resourceRef: repoRef(r), status: "fail" as const, observed, reason });
      if (r.dependabotAlerts === null) return fail(`GitHub didn't let us read whether Dependabot alerts are on for ${r.fullName}.`);
      if (!r.dependabotAlerts) return fail(`Dependabot alerts are off for ${r.fullName}, so vulnerable dependencies go unreported.`);
      if (r.openCriticalAlerts === null) return fail(`Dependabot alerts are on for ${r.fullName}, but GitHub didn't let us read them.`);
      if (stale.length > 0) {
        return fail(`${r.fullName} has ${stale.length} critical Dependabot alert${stale.length === 1 ? "" : "s"} open longer than ${MAX_OPEN_DAYS} days (oldest ${Math.max(...stale.map((a) => a.openDays))} days).`);
      }
      return { resourceRef: repoRef(r), status: "pass", observed, reason: `Dependabot alerts are on for ${r.fullName} and no critical alert is older than ${MAX_OPEN_DAYS} days.` };
    });
  },
};
