import { z } from "zod";

/**
 * An incoming-webhook URL. The fixed host and shape matter: the server posts to this address, so
 * nothing else may be stored here (SSRF).
 */
export const SlackWebhookUrl = z
  .string()
  .trim()
  .regex(/^https:\/\/hooks\.slack\.com\/services\/[A-Z0-9]{1,20}\/[A-Z0-9]{1,20}\/[A-Za-z0-9]{1,64}$/, "Paste the webhook URL from Slack. It starts with https://hooks.slack.com/services/.");

/** Slack said this webhook will never work again: a person has to make a new one. */
export class SlackRejected extends Error {
  constructor(readonly status: number) {
    super(`Slack rejected the webhook (${status}).`);
    this.name = "SlackRejected";
  }
}

const TIMEOUT_MS = 10_000;

/** Posts one message. Errors never carry the URL: it is the credential. */
export async function postToSlack(fetcher: typeof fetch, url: string, text: string): Promise<void> {
  let response: Response;
  try {
    response = await fetcher(SlackWebhookUrl.parse(url), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text, unfurl_links: false }),
      redirect: "error",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new Error("Slack couldn't be reached.");
  }
  if (response.ok) return;
  // Removed app, archived channel, revoked webhook. Anything else (429, 5xx) is worth another try.
  if ([403, 404, 410].includes(response.status)) throw new SlackRejected(response.status);
  throw new Error(`Slack answered ${response.status}.`);
}
