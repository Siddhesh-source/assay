// Fresh, migrated database for each e2e run (runs before `next start`), with the queues installed
// the way the worker installs them on first start.
import { createBoss, ensureQueues } from "@assay/db/queue";
import { createAppDatabase } from "@assay/db/testing";

const adminUrl = process.env.E2E_ADMIN_DATABASE_URL;
if (!adminUrl) throw new Error("E2E_ADMIN_DATABASE_URL is not set");
const { appUrl } = await createAppDatabase(adminUrl, "assay_e2e");
const boss = createBoss(appUrl, "worker");
await boss.start();
await ensureQueues(boss);
await boss.stop({ graceful: false });
console.log("e2e database ready");
