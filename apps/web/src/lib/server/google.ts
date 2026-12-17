import { createKmsKeyService, type GoogleClient, type KeyService } from "@assay/connectors";
import { env } from "./env";

export const GOOGLE_CONNECT_PURPOSE = "google-connect";

/** The Workspace OAuth client, or null when this server isn't set up for Google Workspace. */
export function googleWorkspaceClient(): GoogleClient | null {
  const e = env();
  if (!e.ASSAY_GOOGLE_WORKSPACE_CLIENT_ID || !e.ASSAY_GOOGLE_WORKSPACE_CLIENT_SECRET) return null;
  return {
    clientId: e.ASSAY_GOOGLE_WORKSPACE_CLIENT_ID,
    clientSecret: e.ASSAY_GOOGLE_WORKSPACE_CLIENT_SECRET,
    redirectUri: new URL("/api/v1/integrations/google/callback", e.BETTER_AUTH_URL).toString(),
  };
}

const store = globalThis as { __assayKeys?: KeyService };

/** KMS as our worker identity (decision 0007). */
export function getKeyService(): KeyService {
  const e = env();
  if (!e.ASSAY_KMS_KEY_ID) throw new Error("ASSAY_KMS_KEY_ID isn't set.");
  store.__assayKeys ??= createKmsKeyService({ keyId: e.ASSAY_KMS_KEY_ID, region: e.ASSAY_KMS_REGION });
  return store.__assayKeys;
}
