import { listOrgIds } from "@assay/db";
import { sendJob } from "@assay/db/queue";
import type { PgBoss } from "pg-boss";

/** The UTC date before `now`, as yyyy-mm-dd: the day whose chain head gets published. */
export function previousUtcDate(now: Date): string {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 1));
  return d.toISOString().slice(0, 10);
}

/** One ledger.publish-head per org; the singleton key (org + date) makes a re-run harmless. */
export async function fanOutChainHeads(boss: PgBoss, now: Date): Promise<{ orgs: number; date: string }> {
  const date = previousUtcDate(now);
  const orgIds = await listOrgIds();
  for (const orgId of orgIds) await sendJob(boss, "ledger.publish-head", { orgId, date });
  return { orgs: orgIds.length, date };
}
