import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { newId } from "@assay/db";

export type EmailMessage = { to: string; subject: string; text: string; link?: string };
export type EmailTransport = { send(message: EmailMessage): Promise<void> };

/** Dev and test only: each message becomes a JSON file that tests can read. */
export function outboxTransport(dir: string): EmailTransport {
  return {
    async send(message) {
      await mkdir(dir, { recursive: true });
      await writeFile(join(dir, `${newId()}.json`), JSON.stringify({ ...message, sentAt: new Date().toISOString() }, null, 2));
    },
  };
}

/**
 * An email that wasn't accepted for delivery. `sender`: the mail service won't let this server write to
 * strangers yet; `recipient`: it refused this address; `unavailable`: worth another try.
 */
export class EmailError extends Error {
  constructor(
    readonly reason: "sender" | "recipient" | "unavailable",
    detail: string,
  ) {
    super(`Email not sent (${reason}): ${detail}`);
    this.name = "EmailError";
  }
}

const TIMEOUT_MS = 10_000;
// 401 and 403: a bad key, or a sender whose domain isn't verified (onboarding@resend.dev writes only to
// the account's own address).
const reasonFor = (status: number) => (status === 401 || status === 403 ? "sender" : status === 400 || status === 422 ? "recipient" : "unavailable");

/** Production: Resend's HTTP API (no SDK). */
export function resendTransport(options: { apiKey: string; from: string }): EmailTransport {
  return {
    async send(message) {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${options.apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from: options.from, to: [message.to], subject: message.subject, text: message.text }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      }).catch(() => {
        throw new EmailError("unavailable", "the mail service couldn't be reached");
      });
      // Only the status: Resend's own message repeats addresses, and this error gets logged.
      if (!response.ok) throw new EmailError(reasonFor(response.status), `status ${response.status}`);
    },
  };
}

/** In-memory, for unit and integration tests. */
export function memoryTransport(): EmailTransport & { sent: EmailMessage[] } {
  const sent: EmailMessage[] = [];
  return { sent, send: async (message) => void sent.push(message) };
}
