import { createDirectoryStorage, createS3Storage, type ObjectStorage } from "@assay/ledger";
import { env } from "./env";

const store = globalThis as { __assayEvidence?: ObjectStorage | null };

/** The evidence store, or null when this server has none configured (observed values then show as unavailable). */
export function getEvidenceStorage(): ObjectStorage | null {
  if (store.__assayEvidence !== undefined) return store.__assayEvidence;
  const e = env();
  store.__assayEvidence = e.ASSAY_S3_BUCKET
    ? createS3Storage({
        bucket: e.ASSAY_S3_BUCKET,
        endpoint: e.ASSAY_S3_ENDPOINT,
        region: e.ASSAY_S3_REGION,
        forcePathStyle: Boolean(e.ASSAY_S3_ENDPOINT),
        credentials: e.ASSAY_S3_ACCESS_KEY_ID && e.ASSAY_S3_SECRET_ACCESS_KEY ? { accessKeyId: e.ASSAY_S3_ACCESS_KEY_ID, secretAccessKey: e.ASSAY_S3_SECRET_ACCESS_KEY } : undefined,
      })
    : e.ASSAY_EVIDENCE_DIR
      ? createDirectoryStorage(e.ASSAY_EVIDENCE_DIR)
      : null;
  return store.__assayEvidence;
}
