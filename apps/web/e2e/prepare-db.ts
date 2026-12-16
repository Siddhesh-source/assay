// Fresh, migrated database for each e2e run (runs before `next start`).
import { createAppDatabase } from "@assay/db/testing";

const adminUrl = process.env.E2E_ADMIN_DATABASE_URL;
if (!adminUrl) throw new Error("E2E_ADMIN_DATABASE_URL is not set");
await createAppDatabase(adminUrl, "assay_e2e");
console.log("e2e database ready");
