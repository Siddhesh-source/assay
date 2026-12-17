# Setting up Google Workspace

You do this once per Assay deployment. A customer's Workspace super admin then
connects from **Settings → Integrations → Google Workspace**.

## 1. Create the OAuth client

1. In Google Cloud Console, create (or pick) a project for Assay.
2. Enable the **Admin SDK API**.
3. On the **OAuth consent screen**:
   - set the app to **External** if customers outside your own Workspace
     will connect;
   - add the two scopes:
     - `https://www.googleapis.com/auth/admin.directory.user.readonly`
     - `https://www.googleapis.com/auth/admin.reports.audit.readonly`
   - These are restricted scopes: external use needs Google's verification
     before going live. Until then, add test users.
4. Under **Credentials**, create an **OAuth client ID** of type **Web
   application**, with this authorised redirect URI:
   `https://<your Assay host>/api/v1/integrations/google/callback`
   (for local development, `http://localhost:3000/...`).

This client is separate from the Google sign-in client (`GOOGLE_CLIENT_ID`),
so signing in to Assay never asks for admin access.

## 2. Configure Assay

Keep these out of the repo.

| Variable | Where | Value |
| --- | --- | --- |
| `ASSAY_GOOGLE_WORKSPACE_CLIENT_ID` | web, worker | The OAuth client ID |
| `ASSAY_GOOGLE_WORKSPACE_CLIENT_SECRET` | web, worker | The client secret |
| `ASSAY_KMS_KEY_ID` | web, worker | `alias/assay-secrets` (decision 0007) |
| `ASSAY_KMS_REGION` | web, worker | `ap-south-1` |

Both apps need the `assay-worker` AWS identity, because only that role can
use the KMS key (`AWS_PROFILE=assay-worker` locally). The web seals the
refresh token on connect; the worker opens it on each sync.

## 3. Connect and check

- A **super admin** clicks **Connect Google Workspace** and allows both
  permissions. If either is unticked, Assay refuses the grant and asks again.
- Back in Assay, the Workspace shows **Connected**, and the first check runs
  on the next sync.
- Under the Workspace, an owner or admin can paste the work addresses of
  people who have left. GW-02 uses this list.
  - Addresses are hashed with the org's salt before storage and are never
    shown back; only the count is.
  - Without a list, GW-02 is not applicable.
- If someone removes Assay's access in Google, the next sync marks it
  **Reconnect needed**, and syncs stop until someone reconnects.

## What Assay reads

For each user: whether they're enrolled in 2-step verification, whether it's
enforced, whether they're an admin or delegated admin, whether they're
suspended or archived, and their last sign-in and creation times. Addresses
are kept only as salted hashes, in snapshots and evidence alike.

Google notes that `lastLoginTime` in a user list can lag. GW-04 allows 90
days, which is well beyond that lag.
