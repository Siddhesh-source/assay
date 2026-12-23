// Assay worker: runs connectors, control tests and agents (docs/tdd.md "Jobs, scheduling and retries").
import { AiEnv, providersFromEnv } from "@assay/ai";
import { createAwsSts, createKmsKeyService, snapshotAws } from "@assay/connectors";
import { createS3Storage } from "@assay/ledger";
import { parseEnv } from "./env";
import { log } from "./log";
import { startWorker } from "./worker";

const env = parseEnv(process.env);
const storage = createS3Storage({
  bucket: env.ASSAY_S3_BUCKET,
  endpoint: env.ASSAY_S3_ENDPOINT,
  region: env.ASSAY_S3_REGION,
  forcePathStyle: Boolean(env.ASSAY_S3_ENDPOINT),
  credentials:
    env.ASSAY_S3_ACCESS_KEY_ID && env.ASSAY_S3_SECRET_ACCESS_KEY
      ? { accessKeyId: env.ASSAY_S3_ACCESS_KEY_ID, secretAccessKey: env.ASSAY_S3_SECRET_ACCESS_KEY }
      : undefined,
});
const github = env.GITHUB_APP_ID && env.GITHUB_APP_PRIVATE_KEY ? { appId: env.GITHUB_APP_ID, privateKey: env.GITHUB_APP_PRIVATE_KEY } : null;
const keys = env.ASSAY_KMS_KEY_ID ? createKmsKeyService({ keyId: env.ASSAY_KMS_KEY_ID, region: env.ASSAY_KMS_REGION }) : null;
const google =
  env.ASSAY_GOOGLE_WORKSPACE_CLIENT_ID && env.ASSAY_GOOGLE_WORKSPACE_CLIENT_SECRET
    ? { clientId: env.ASSAY_GOOGLE_WORKSPACE_CLIENT_ID, clientSecret: env.ASSAY_GOOGLE_WORKSPACE_CLIENT_SECRET }
    : null;
// AI_* (packages/ai): unset means findings are recorded without an explanation.
const models = providersFromEnv(AiEnv.parse(process.env));
if (!models) log("warn", "no model configured (AI_BASE_URL, AI_MODEL_FAST): findings won't be explained");
if (!env.ASSAY_APP_URL) log("warn", "ASSAY_APP_URL is unset: Slack alerts go out without links");
const worker = await startWorker(env.DATABASE_URL, { storage, sts: createAwsSts(env.ASSAY_AWS_REGION), snapshotAws, github, keys, google, models, alerts: { keys, fetch, appUrl: env.ASSAY_APP_URL ?? null } });

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    log("info", `received ${signal}, finishing running jobs`);
    void worker.stop().then(() => process.exit(0));
  });
}
