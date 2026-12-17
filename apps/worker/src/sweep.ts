import { listSweepTargets } from "@assay/db";
import { sendJob } from "@assay/db/queue";
import type { PgBoss } from "pg-boss";

/**
 * The hourly fan-out: one sync job per active integration in every org. The singleton key is the
 * integration id, so a sync still queued from the last sweep is not doubled.
 */
export async function runSweep(boss: PgBoss): Promise<{ targets: number; enqueued: number }> {
  const targets = await listSweepTargets();
  let enqueued = 0;
  for (const t of targets) {
    const id = await sendJob(boss, `sync.${t.kind}`, { orgId: t.orgId, integrationId: t.integrationId });
    if (id) enqueued += 1;
  }
  return { targets: targets.length, enqueued };
}
