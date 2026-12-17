export type IntegrationRow = {
  id: string;
  kind: "aws" | "github" | "google";
  accountId: string;
  status: "pending" | "active" | "error" | "revoked";
  externalId: string | null;
  verifiedAt: string | null;
  lastError: { code: string; reason: string; at: string } | null;
  stackLink: string | null;
};
