import nodemailer from "nodemailer";
import { EmailError, type EmailTransport } from "./email";

export type SmtpOptions = { host: string; port: number; user: string; password: string; from: string };
type SmtpFailure = { code?: unknown; command?: unknown; response?: unknown; responseCode?: unknown; permanent?: unknown };

const TIMEOUT_MS = 10_000;
/** Gmail's "daily sending limit" is a permanent 550 like an unknown mailbox, but it isn't the address's fault. */
const LIMIT = /\b5\.4\.5\b|limit/i;

/** Who has to act on a failed send. Only codes are kept: servers repeat addresses in their replies. */
export function smtpError(error: unknown): EmailError {
  const e = (typeof error === "object" && error !== null ? error : {}) as SmtpFailure;
  const detail = [e.code, e.responseCode].filter((v) => typeof v === "string" || typeof v === "number").join(" ") || "unknown error";
  if (e.permanent === true && !LIMIT.test(String(e.response))) {
    if (e.code === "EAUTH" || e.command === "MAIL FROM") return new EmailError("sender", detail);
    if (e.command === "RCPT TO") return new EmailError("recipient", detail);
  }
  return new EmailError("unavailable", detail);
}

/** Any SMTP server, such as Gmail with an app password. Always encrypted: the password never goes out in the clear. */
export function smtpTransport(options: SmtpOptions): EmailTransport {
  const mailer = nodemailer.createTransport({
    host: options.host,
    port: options.port,
    secure: options.port === 465,
    requireTLS: true,
    auth: { user: options.user, pass: options.password },
    connectionTimeout: TIMEOUT_MS,
    greetingTimeout: TIMEOUT_MS,
    socketTimeout: TIMEOUT_MS,
  });
  return {
    async send(message) {
      try {
        await mailer.sendMail({ from: options.from, to: message.to, subject: message.subject, text: message.text });
      } catch (error) {
        throw smtpError(error);
      }
    },
  };
}
