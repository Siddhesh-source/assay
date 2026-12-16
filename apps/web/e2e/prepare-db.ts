// Fresh, migrated database for each e2e run (runs before `next start`).
import { recreateE2eDatabase } from "@assay/db/testing";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");
await recreateE2eDatabase(url);
console.log("e2e database ready");
