import { AppError, can, writeAudit, type Actor } from "@assay/auth";
import { openSecret, sealSecret, type KeyService } from "@assay/connectors";
import { newId, notifyEvent, slackChannels, withTenant } from "@assay/db";
import { sendJob } from "@assay/db/queue";
import { eq } from "drizzle-orm";
import type { PgBoss } from "pg-boss";
import { z } from "zod";
import { isTimeZone, localClock } from "./clock";
import { postToSlack, SlackRejected, SlackWebhookUrl } from "./slack";

export const ChannelInput = z.object({
  webhookUrl: SlackWebhookUrl,
  label: z.string().trim().min(1, "Name the channel.").max(80),
  timezone: z.string().max(64).refine(isTimeZone, "Pick a time zone from the list."),
});
export type ChannelInput = z.infer<typeof ChannelInput>;

/** What settings shows. The webhook is never read back. */
export type SlackChannel = { label: string; timezone: string; status: "pending" | "active" | "error"; lastError: string | null; lastSentAt: string | null };

export async function getSlackChannel(orgId: string): Promise<SlackChannel | null> {
  const [row] = await withTenant(orgId, (tx) => tx.select().from(slackChannels).where(eq(slackChannels.orgId, orgId)));
  return row ? { label: row.label, timezone: row.timezone, status: row.status, lastError: row.lastError, lastSentAt: row.lastSentAt?.toISOString() ?? null } : null;
}

function assertAllowed(actor: Actor) {
  if (!can(actor.role, "integration:create")) throw new AppError("forbidden", "Your role can't change alerts.");
}

/** Saves the org's one channel, replacing any before it, and queues a hello so a bad URL shows up at once. */
export async function saveSlackChannel(args: { boss: PgBoss; keys: KeyService; orgId: string; actor: Actor; input: ChannelInput; now?: Date }): Promise<void> {
  const { boss, keys, orgId, actor, input } = args;
  assertAllowed(actor);
  // A new id each time: the seal is bound to it, so an old secret can't be paired with a new row.
  const id = newId();
  const wrappedWebhook = await sealSecret(keys, input.webhookUrl, { orgId, integrationId: id });
  const values = { id, label: input.label, timezone: input.timezone, wrappedWebhook, status: "pending" as const, lastError: null, lastSentAt: null };
  // Connected late on a Monday: the first digest is next week's, not one straight away.
  const clock = localClock(args.now ?? new Date(), input.timezone);
  const lastDigestOn = clock.weekday === 1 && clock.hour >= 9 ? clock.date : null;
  await withTenant(orgId, async (tx) => {
    await tx.insert(slackChannels).values({ orgId, ...values, lastDigestOn }).onConflictDoUpdate({ target: slackChannels.orgId, set: values });
    await writeAudit(tx, { orgId, actorUserId: actor.userId, action: "slack.connected", targetType: "slack_channel", targetId: id, details: { label: input.label, timezone: input.timezone } });
    await notifyEvent(tx, { orgId, type: "slack.updated", ids: [id] });
  });
  await sendJob(boss, "notify.event", { orgId, kind: "connected" });
}

/** Forgets the channel and its sealed URL. */
export async function removeSlackChannel(args: { orgId: string; actor: Actor }): Promise<{ removed: boolean }> {
  const { orgId, actor } = args;
  assertAllowed(actor);
  return withTenant(orgId, async (tx) => {
    const [row] = await tx.delete(slackChannels).where(eq(slackChannels.orgId, orgId)).returning({ id: slackChannels.id, label: slackChannels.label });
    if (!row) return { removed: false };
    await writeAudit(tx, { orgId, actorUserId: actor.userId, action: "slack.disconnected", targetType: "slack_channel", targetId: row.id, details: { label: row.label } });
    await notifyEvent(tx, { orgId, type: "slack.updated", ids: [row.id] });
    return { removed: true };
  });
}

export type AlertDeps = { keys: KeyService | null; fetch: typeof fetch };
export type Delivery = { sent: true } | { sent: false; reason: string };

/**
 * Sends one message to the org's channel. A rejected webhook marks the channel and stops there;
 * anything passing throws, and the queue tries again. Delivery is at least once.
 */
export async function deliver(deps: AlertDeps, orgId: string, text: string): Promise<Delivery> {
  const [row] = await withTenant(orgId, (tx) => tx.select().from(slackChannels).where(eq(slackChannels.orgId, orgId)));
  if (!row) return { sent: false, reason: "no Slack channel" };
  if (row.status === "error") return { sent: false, reason: "the channel needs reconnecting" };
  if (!deps.keys) throw new Error("ASSAY_KMS_KEY_ID isn't set, so the Slack webhook can't be opened.");
  const url = await openSecret(deps.keys, row.wrappedWebhook, { orgId, integrationId: row.id });

  // By row id: a channel saved while this was in flight keeps its own status.
  const mark = (values: Partial<typeof slackChannels.$inferInsert>) =>
    withTenant(orgId, async (tx) => {
      await tx.update(slackChannels).set(values).where(eq(slackChannels.id, row.id));
      if (values.status !== row.status) await notifyEvent(tx, { orgId, type: "slack.updated", ids: [row.id] });
    });
  try {
    await postToSlack(deps.fetch, url, text);
  } catch (error) {
    if (!(error instanceof SlackRejected)) throw error;
    await mark({ status: "error", lastError: "Slack no longer accepts this webhook. Create a new one and save it here." });
    return { sent: false, reason: error.message };
  }
  await mark({ status: "active", lastError: null, lastSentAt: new Date() });
  return { sent: true };
}

/** The hello never got through: say so instead of leaving the channel "Checking…" for good. */
export async function failConnection(orgId: string): Promise<void> {
  await withTenant(orgId, async (tx) => {
    const [row] = await tx.select().from(slackChannels).where(eq(slackChannels.orgId, orgId)).for("update");
    if (row?.status !== "pending") return;
    await tx.update(slackChannels).set({ status: "error", lastError: "The test message didn't get through. Save the webhook again." }).where(eq(slackChannels.id, row.id));
    await notifyEvent(tx, { orgId, type: "slack.updated", ids: [row.id] });
  });
}
