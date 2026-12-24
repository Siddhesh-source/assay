# Getting started

From a fresh clone to a working Assay on your own machine. The demo company needs
no AWS, GitHub, Google or AI account.

## 1. Install

You need Node 24, pnpm 10 and Postgres 18.

```sh
pnpm install
```

## 2. Create the database

Follow [Local development database](setup/local-database.md), "A new machine".
You end up with Postgres on port 54329, a database called `assay_dev` and every
migration applied.

## 3. Configure the web app

Copy `apps/web/.env.example` to `apps/web/.env.local` and set:

```sh
DATABASE_URL=postgres://app_user@localhost:54329/assay_dev
BETTER_AUTH_SECRET=        # paste the output of: openssl rand -base64 48
EMAIL_TRANSPORT=outbox
ASSAY_EVIDENCE_DIR=.evidence/dev
```

`outbox` sends nothing. Each email becomes a file in `apps/web/.outbox/`, with the
sign-in link inside.

## 4. Fill it with a demo company

`seed:demo` reads `apps/worker/.env`. Copy `apps/worker/.env.example` to it, set the
same `DATABASE_URL`, then use the email you will sign in with:

```sh
pnpm seed:demo you@example.com
pnpm dev
```

Open <http://localhost:3000>, ask for a sign-in link, and open the link from the
newest file in `apps/web/.outbox/`. The demo company is at `/northwind-demo`.

## 5. Look around

| Go to | Try |
| --- | --- |
| Overview | Readiness, and the one finding to fix first |
| Findings | Move with `j` and `k`, open with `Enter`, ask for a fix with `f` |
| Evidence | Press **Verify** and watch every record being checked |
| Policies | Open the Incident Response Policy and answer its open question |
| Trust page | Follow the public link: this is what a buyer sees |
| `/audit/northwind-demo` | The read-only view an auditor gets |

Create another organisation to see the real first-run setup.

## 6. Connect real systems

| System | Guide | Status |
| --- | --- | --- |
| GitHub | [github-app.md](setup/github-app.md) | Working: scanned real repositories, and opened a real fix |
| Slack | [slack.md](setup/slack.md) | Working: a real channel is connected |
| Email | [email.md](setup/email.md) | Working |
| AWS | [aws.md](setup/aws.md) | Next phase: built, not yet run on a real account |
| Google Workspace | [google-workspace.md](setup/google-workspace.md) | Next phase: built, not yet run on a real Workspace |

Scans, explanations and fixes run in the worker: `pnpm worker`. It keeps evidence in
S3-compatible storage (`ASSAY_S3_*` in `apps/worker/.env`). The AI agents also need
the `AI_*` settings there. Without them, findings still appear
and simply have no explanation.

## Everyday commands

```sh
pnpm dev          # the web app
pnpm worker       # scans, tests, agents, alerts
pnpm check        # lint, types and tests everywhere
pnpm --filter @assay/ai evals    # score the AI agents; needs no key
pnpm screenshots  # retake every picture in screenshots/
```

Integration tests need Docker, or `TEST_DATABASE_URL` pointing at a Postgres server.
`pnpm screenshots` and the browser tests need `E2E_DATABASE_URL`: a throwaway
Postgres server, signed in as a superuser. Never point either at a database you
want to keep.
