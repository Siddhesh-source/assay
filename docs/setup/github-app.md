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
   - **Permissions, read-only:** Metadata, Administration, Organization
     administration, Members, Dependabot alerts, Secret scanning alerts.
   - **Permissions, read and write:** Contents and Pull requests. These are
     for remediation: see "Remediation pull requests" below.
   - **Events:** Branch protection rule, Member, Organization, Pull request,
     Repository, Repository ruleset.
   - **Where can it be installed:** any account, if customers install it.
3. Generate a **private key** and a **client secret**.

## Remediation pull requests

Assay drafts Terraform fixes for some failing tests. Drafting only reads: code
search and file reads, which need **Contents**. The one write Assay ever makes is
after a person clicks **Approve** on a drafted fix:

1. It checks every file it is about to change still has the content the fix was
   drafted against. If one moved on, nothing is pushed and the fix goes back to
   a person.
2. It creates a branch `assay/fix-<test>-<short-id>` off the default branch,
   commits the approved files there, and opens a pull request. It never pushes
   to an existing branch of yours, never merges, and never approves.
3. When that pull request merges (the **Pull request** webhook), Assay marks the
   fix merged and re-syncs, so the next test run shows whether it worked.

Approval, the opened PR and the merge each write an audit log entry.

### Granting write to an existing app

An app registered before remediation has read-only permissions. To turn
remediation on:

1. In the app's settings, open **Permissions & events** and set **Contents** and
   **Pull requests** to **Read and write**. Save.
2. GitHub asks every account that installed the app to accept the new
   permissions (**Settings → GitHub Apps → Configure → Review request**). Until
   an account accepts, GitHub refuses the pull request and Assay shows that on
   the fix, with what to do.

Try the first one on a throwaway repository with a Terraform file in
`terraform/`, `infra/`, `iac/`, `deploy/` or the root. Owners and admins can
change those folders per repository on the integrations page.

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
