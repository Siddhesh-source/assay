import { join } from "node:path";

export const E2E_PORT = Number(process.env.E2E_PORT ?? 3419);
export const BASE_URL = `http://localhost:${E2E_PORT}`;
export const OUTBOX_DIR = join(import.meta.dirname, "..", ".outbox", "e2e");
/** The evidence store the e2e server and the specs share (ASSAY_EVIDENCE_DIR): there is no S3 here. */
export const EVIDENCE_DIR = join(import.meta.dirname, "..", ".evidence", "e2e");
/** The only /ops user in the e2e run (ASSAY_OPS_EMAILS). */
export const OPS_EMAIL = "ops-staff@example.com";

// The server needs Postgres. CI: a service container. Locally: E2E_DATABASE_URL, a superuser URL on any server.
// prepare-db creates assay_e2e as migrator; the app connects as app_user (test-only password, see @assay/db/testing).
export const ADMIN_DATABASE_URL = process.env.E2E_DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/postgres";
const app = new URL(ADMIN_DATABASE_URL);
app.username = "app_user";
app.password = "app-user-test-only";
app.pathname = "/assay_e2e";
export const APP_DATABASE_URL = app.toString();
