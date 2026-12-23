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

## Trying several accounts on one machine

Set `EMAIL_TRANSPORT=outbox`. Nothing is sent: every email becomes a JSON file in
`apps/web/.outbox/`, and its `link` works in any browser. Use a second browser
profile for the second account. Production refuses this setting.

## When a send fails

The invite form says why and no invite is saved, so it can simply be sent again.
The server log has `Email not sent (sender)`, `(recipient)` or `(unavailable)`
with the status, and never the address.
