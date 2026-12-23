import { outboxTransport, resendTransport, smtpTransport, type EmailTransport } from "@assay/auth";
import { env } from "./env";

let transport: EmailTransport | undefined;

export function getEmailTransport(): EmailTransport {
  if (!transport) {
    const e = env();
    transport =
      e.EMAIL_TRANSPORT === "resend"
        ? resendTransport({ apiKey: e.RESEND_API_KEY ?? "", from: e.EMAIL_FROM ?? "" })
        : e.EMAIL_TRANSPORT === "smtp"
          ? smtpTransport({ host: e.SMTP_HOST ?? "", port: e.SMTP_PORT, user: e.SMTP_USER ?? "", password: e.SMTP_PASSWORD ?? "", from: e.EMAIL_FROM ?? "" })
          : outboxTransport(e.EMAIL_OUTBOX_DIR);
  }
  return transport;
}
