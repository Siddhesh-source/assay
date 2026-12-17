# Setting up the Assay GitHub App

You do this once per Assay deployment. Customers then install the app from
**Settings → Integrations → GitHub**.

## 1. Register the app

1. Copy `infra/github-app/manifest.json` and replace every `BASE_URL` with your
   Assay host (for local development, a tunnel to `localhost:3000`, because
   GitHub has to reach the webhook).
2. On GitHub go to **Settings → Developer settings → GitHub Apps → New GitHub
   App** (for an organisation: the org's settings) and enter the same values:
   - **Callback URL:** `/api/v1/integrations/github/callback`.
   - **Request user authorization (OAuth) during installation:** on. Assay
     only links an installation that the installing person's own GitHub
     account can see, and this switch is what sends it the code to check.
   - **Webhook URL:** `/api/webhooks/github`, with a random secret of at
     least 20 characters.
   - **Permissions** (all read-only): Metadata, Administration, Organization
     administration, Members, Pull requests, Dependabot alerts, Secret
     scanning alerts.
   - **Events:** Branch protection rule, Member, Organization, Pull request,
     Repository, Repository ruleset.
   - **Where can it be installed:** any account, if customers install it.
3. Generate a **private key** and a **client secret**.

The app never writes. Remediation PRs (T11) will ask for Contents and Pull
requests write as a separate, approved change.

## 2. Configure Assay

Keep these out of the repo: put them in the web and worker environments, or in
`apps/web/.env.local` and `apps/worker/.env` locally.

| Variable | Where | Value |
| --- | --- | --- |
| `GITHUB_APP_SLUG` | web | The app's URL name, as in `github.com/apps/<slug>` |
| `GITHUB_APP_CLIENT_ID` | web | The app's client ID |
| `GITHUB_APP_CLIENT_SECRET` | web | The client secret |
| `GITHUB_APP_WEBHOOK_SECRET` | web | The webhook secret |
| `GITHUB_APP_ID` | worker | The numeric app ID |
| `GITHUB_APP_PRIVATE_KEY` | worker | The private key PEM; `\n` escapes are accepted |

These are separate from `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET`, which are
the OAuth app for signing in.

## 3. Check it

- **Settings → Integrations** shows **Install GitHub App** to owners and
  admins.
- After installing, you come back with "GitHub is connected", and the first
  check runs on the next sync.
- If you aren't a GitHub org owner, GitHub asks an owner to approve the
  install, and Assay says the install was requested.

## What the org 2FA test can see

GitHub only shows "members without 2FA" to org owners. The app reads the
org's **Require two-factor authentication** setting instead. If GitHub shows
neither, GH-01 fails and says it couldn't confirm, rather than guessing.
