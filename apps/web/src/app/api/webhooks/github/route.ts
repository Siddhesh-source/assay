import { revokeGitHubInstallation, verifyWebhookSignature, webhookAction } from "@assay/connectors";
import { findIntegrationsByRef } from "@assay/db";
import { sendJob } from "@assay/db/queue";
import { env } from "../../../../lib/server/env";
import { getQueueClient } from "../../../../lib/server/ops";

const MAX_BODY = 1_000_000;

/**
 * GitHub App webhooks. The signature is checked before the body is parsed. A webhook only revokes
 * an uninstalled app or queues a re-sync; it never writes evidence (TDD).
 */
export async function POST(request: Request): Promise<Response> {
  const secret = env().GITHUB_APP_WEBHOOK_SECRET;
  if (!secret) return new Response(null, { status: 404 });
  const raw = await request.text();
  if (raw.length > MAX_BODY || !verifyWebhookSignature(secret, raw, request.headers.get("x-hub-signature-256"))) {
    return new Response(null, { status: 401 });
  }

  const action = webhookAction(request.headers.get("x-github-event"), JSON.parse(raw) as unknown);
  if (action.kind === "revoke") await revokeGitHubInstallation(action.installationId, action.reason);
  if (action.kind === "resync") {
    const active = (await findIntegrationsByRef("github", String(action.installationId))).filter((m) => m.status === "active");
    const boss = active.length > 0 ? await getQueueClient() : null;
    for (const m of active) if (boss) await sendJob(boss, "sync.github", { orgId: m.orgId, integrationId: m.integrationId });
  }
  return new Response(null, { status: 202 });
}
