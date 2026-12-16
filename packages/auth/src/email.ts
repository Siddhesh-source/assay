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

/** Production: Resend's HTTP API (no SDK). */
export function resendTransport(options: { apiKey: string; from: string }): EmailTransport {
  return {
    async send(message) {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${options.apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from: options.from, to: [message.to], subject: message.subject, text: message.text }),
      });
      if (!response.ok) throw new Error(`Email send failed with status ${response.status}`);
    },
  };
}

/** In-memory, for unit and integration tests. */
export function memoryTransport(): EmailTransport & { sent: EmailMessage[] } {
  const sent: EmailMessage[] = [];
  return { sent, send: async (message) => void sent.push(message) };
}
