import { randomBytes } from "node:crypto";
import { AppError, can, writeAudit, type Actor } from "@assay/auth";
import { integrations, newId, withTenant } from "@assay/db";
import { and, asc, eq } from "drizzle-orm";
import type { VerifyErrorCode } from "../types";
import type { AwsSts } from "./sts";
import { verifyAws } from "./verify";

/** What integrations.config holds for AWS. No keys: only the role we assume and its external ID. */
export type AwsConfig = {
  externalId: string;
  roleArn: string;
  verifiedAt?: string;
  lastError?: { code: VerifyErrorCode; reason: string; at: string };
};

export type IntegrationView = {
  id: string;
  kind: "aws" | "github" | "google";
  accountId: string;
  /** GitHub: the org or user the app is installed on. */
  accountLogin: string | null;
  /** Google: how many departed people are on the GW-02 list; null when none was entered. */
  departedCount: number | null;
  /** GitHub: per-repository folders a drafted fix may change; empty means the defaults everywhere. */
  iacFolders: Record<string, string[]>;
  status: "pending" | "active" | "error" | "revoked";
  externalId: string | null;
  roleArn: string | null;
  verifiedAt: string | null;
  lastError: AwsConfig["lastError"] | null;
  createdAt: Date;
};

export const AWS_ROLE_NAME = "AssayReadOnly";
const ACCOUNT_ID = /^\d{12}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Row = typeof integrations.$inferSelect;

function view(row: Row): IntegrationView {
  const config = row.config as Partial<AwsConfig> & { accountLogin?: string; departed?: string[]; iacFolders?: Record<string, string[]> };
  return {
    id: row.id,
    kind: row.kind,
    accountId: row.externalRef,
    accountLogin: config.accountLogin ?? null,
    departedCount: Array.isArray(config.departed) ? config.departed.length : null,
    iacFolders: config.iacFolders ?? {},
    status: row.status,
    externalId: config.externalId ?? null,
    roleArn: config.roleArn ?? null,
    verifiedAt: config.verifiedAt ?? null,
    lastError: config.lastError ?? null,
    createdAt: row.createdAt,
  };
}

export async function listIntegrations(orgId: string): Promise<IntegrationView[]> {
  const rows = await withTenant(orgId, (tx) => tx.select().from(integrations).orderBy(asc(integrations.createdAt)));
  return rows.map(view);
}

/**
 * Registers an AWS account as `pending` with a fresh external ID. Registering the same account
 * again returns the existing row, so the ID stays stable while the customer deploys the stack.
 */
export async function registerAwsIntegration(input: { actor: Actor; orgId: string; accountId: string }): Promise<IntegrationView> {
  if (!can(input.actor.role, "integration:create")) throw new AppError("forbidden", "You can't connect integrations here.");
  const accountId = input.accountId.replace(/[\s-]/g, "");
  if (!ACCOUNT_ID.test(accountId)) throw new AppError("invalid_input", "An AWS account ID is 12 digits.");

  return withTenant(input.orgId, async (tx) => {
    const config: AwsConfig = {
      externalId: randomBytes(32).toString("hex"),
      roleArn: `arn:aws:iam::${accountId}:role/${AWS_ROLE_NAME}`,
    };
    const [created] = await tx
      .insert(integrations)
      .values({ id: newId(), orgId: input.orgId, kind: "aws", externalRef: accountId, config })
      .onConflictDoNothing()
      .returning();
    if (created) {
      await writeAudit(tx, {
        orgId: input.orgId,
        actorUserId: input.actor.userId,
        action: "integration.registered",
        targetType: "integration",
        targetId: created.id,
        details: { kind: "aws", accountId },
      });
      return view(created);
    }
    const [existing] = await tx
      .select()
      .from(integrations)
      .where(and(eq(integrations.kind, "aws"), eq(integrations.externalRef, accountId)));
    if (!existing) throw new Error("integration conflict without a row");
    return view(existing);
  });
}

/** CloudFormation quick-create link with the external ID and our principal prefilled. */
export function awsStackLink(
  externalId: string,
  options: { templateUrl: string; principalArn: string; region: string },
): string {
  const params = new URLSearchParams({
    templateURL: options.templateUrl,
    stackName: AWS_ROLE_NAME,
    param_ExternalId: externalId,
    param_AssayPrincipalArn: options.principalArn,
  });
  return `https://${options.region}.console.aws.amazon.com/cloudformation/home?region=${options.region}#/stacks/quickcreate?${params}`;
}

/**
 * Checks the connection now. AWS is called outside any transaction; the result is then recorded:
 * success makes the integration active, failure keeps a never-verified one pending and marks an
 * active one as error.
 */
export async function verifyAwsIntegration(
  input: { actor: Actor; orgId: string; integrationId: string; now?: Date },
  sts: AwsSts,
): Promise<IntegrationView> {
  if (!can(input.actor.role, "integration:verify")) throw new AppError("forbidden", "You can't verify integrations here.");
  const notFound = new AppError("not_found", "That integration doesn't exist.");
  if (!UUID.test(input.integrationId)) throw notFound;
  const [row] = await withTenant(input.orgId, (tx) =>
    tx.select().from(integrations).where(eq(integrations.id, input.integrationId)),
  );
  if (!row || row.kind !== "aws") throw notFound;
  const before = view(row);
  if (!before.externalId || !before.roleArn) throw notFound;

  const result = await verifyAws({ accountId: before.accountId, roleArn: before.roleArn, externalId: before.externalId }, sts);
  const at = (input.now ?? new Date()).toISOString();
  const config: AwsConfig = result.ok
    ? { externalId: before.externalId, roleArn: before.roleArn, verifiedAt: at }
    : {
        externalId: before.externalId,
        roleArn: before.roleArn,
        ...(before.verifiedAt ? { verifiedAt: before.verifiedAt } : {}),
        lastError: { code: result.code, reason: result.reason, at },
      };
  const status = result.ok ? "active" : row.status === "active" ? "error" : row.status;

  return withTenant(input.orgId, async (tx) => {
    const [updated] = await tx
      .update(integrations)
      .set({ status, config })
      .where(eq(integrations.id, row.id))
      .returning();
    if (!updated) throw notFound;
    await writeAudit(tx, {
      orgId: input.orgId,
      actorUserId: input.actor.userId,
      action: result.ok ? "integration.verified" : "integration.verify_failed",
      targetType: "integration",
      targetId: row.id,
      details: result.ok ? { kind: "aws" } : { kind: "aws", code: result.code },
    });
    return view(updated);
  });
}
