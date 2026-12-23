# Setting up email

Sign-in links and invites are emails. If they can't reach a person, that person
can't get in.

## Sending to anyone

1. In Resend, open **Domains → Add domain** and enter a domain you own.
2. Add the DNS records it shows (SPF and DKIM) at your DNS provider, then press
   **Verify**.
3. Set these for `apps/web`, and restart it:

| Variable | Value |
| --- | --- |
| `EMAIL_TRANSPORT` | `resend` |
| `RESEND_API_KEY` | An API key with sending access |
| `EMAIL_FROM` | An address on that domain, such as `Assay <hello@your-domain.com>` |

`onboarding@resend.dev` is Resend's test sender. It only delivers to the address
that owns the Resend account, so invites and sign-in links for anyone else are
refused.

## Without a domain: Gmail or any SMTP server

Good for a demo or a small team. For customers, use a domain.

1. Turn on 2-Step Verification for the Google account, then create an app password
   at <https://myaccount.google.com/apppasswords>.
2. Set these for `apps/web`, and restart it:

| Variable | Value |
| --- | --- |
| `EMAIL_TRANSPORT` | `smtp` |
| `SMTP_HOST` | `smtp.gmail.com` |
| `SMTP_PORT` | `465` (the default), or `587` for servers that use STARTTLS |
| `SMTP_USER` | The full Gmail address |
| `SMTP_PASSWORD` | The app password, without spaces |
| `EMAIL_FROM` | `Assay <the same address>` |

- Gmail always sends from the signed-in address, whatever `EMAIL_FROM` says.
- Gmail allows 500 recipients a day (2,000 on Workspace).
- Gmail accepts mail for addresses that don't exist and bounces it later, so the
  invite form can't warn about a typo. The bounce arrives in that Gmail inbox.
- The connection is always encrypted. A server without TLS is refused.

## Trying several accounts on one machine

Set `EMAIL_TRANSPORT=outbox`. Nothing is sent: every email becomes a JSON file in
`apps/web/.outbox/`, and its `link` works in any browser. Use a second browser
profile for the second account. Production refuses this setting.

## When a send fails

The invite form says why and no invite is saved, so it can simply be sent again.
The server log has `Email not sent (sender)`, `(recipient)` or `(unavailable)`
with the status or error code, and never the address.
