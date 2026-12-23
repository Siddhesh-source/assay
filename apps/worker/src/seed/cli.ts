// pnpm seed:demo <your sign-in email>: fills a local database with a demo organisation.
import { join, resolve } from "node:path";
import { AiEnv, providersFromEnv } from "@assay/ai";
import { AppError } from "@assay/auth";
import { closeTenantPool } from "@assay/db";
import { createDirectoryStorage } from "@assay/ledger";
import { z } from "zod";
import { DEMO_SLUG, seedDemo } from "./demo";
import { assertLocal } from "./guard";

const ownerEmail = z.email("Usage: pnpm seed:demo <your sign-in email>").parse(process.argv[2]);
assertLocal(process.env.DATABASE_URL, process.env.NODE_ENV);
// The web app reads the same folder through ASSAY_EVIDENCE_DIR=.evidence/dev.
const storage = createDirectoryStorage(resolve(process.env.ASSAY_EVIDENCE_DIR ?? join(import.meta.dirname, "../../../web/.evidence/dev")));
try {
  const result = await seedDemo({ storage, models: providersFromEnv(AiEnv.parse(process.env)), ownerEmail });
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
} catch (error) {
  if (!(error instanceof AppError) || error.code !== "slug_taken") throw error;
  process.stdout.write(`/${DEMO_SLUG} already exists; nothing changed. Evidence can't be deleted, so start over with a new database.\n`);
} finally {
  await closeTenantPool();
}
