# Deployment

Assay has not been deployed yet. This page says where it can run and how to put it there.

## Can it run on Cloudflare's free plan alone?

**No.** Three things block it, and none is a setting. Cloudflare's limits were read on 25 December
2026; Assay's figures are from the [v1 benchmarks](../benchmarks/v1.md).

| Assay needs | Cloudflare free gives | Result |
| --- | --- | --- |
| 10 to 29 ms of processor time for almost every page | [10 ms per request](https://developers.cloudflare.com/workers/platform/limits/), then error 1102 | **Blocked** |
| A worker that runs all the time, and starts the Terraform program | No free [containers](https://developers.cloudflare.com/containers/pricing/). Scheduled jobs also get 10 ms, and [starting programs](https://developers.cloudflare.com/workers/runtime-apis/nodejs/) isn't supported | **Blocked** |
| Postgres, whose row-level security keeps customers apart | [D1](https://developers.cloudflare.com/d1/platform/limits/), which is SQLite and has no row-level security | **Blocked** |
| Live updates through Postgres `LISTEN` | [Hyperdrive doesn't support it](https://developers.cloudflare.com/hyperdrive/reference/supported-databases-and-features/) | Needs a rewrite |
| Next.js 16 with `proxy.ts` | [OpenNext](https://opennext.js.org/cloudflare) supports it, `proxy.ts` as experimental | Possible, not tried |
| About 8 MB of server code | [64 MiB](https://developers.cloudflare.com/workers/platform/limits/) | Fits |
| Write-once evidence files | [R2](https://developers.cloudflare.com/r2/pricing/): 10 GB free, with [conditional writes](https://developers.cloudflare.com/r2/api/s3/conditional-operations/) | Fits |

We measured processor time on a fast laptop and didn't deploy to Cloudflare, which counts it in its
own way. The overview, the first screen after sign-in, needs about three times the limit, so a
different way of counting is unlikely to save it. Getting every page under 10 ms, replacing the
database and splitting the worker into tiny steps would be a different product, with weaker
separation between customers.

A free database elsewhere doesn't rescue it either. [Neon's free plan](https://neon.com/docs/introduction/plans)
gives 100 compute hours a month, or 400 hours at the smallest size, and relies on the database
sleeping. Assay's worker asks for work about 21 times a second, so it never sleeps and would run out
around day 17.

## What to do instead

**Cloudflare free in front, one small server behind.** Cloudflare handles the domain, HTTPS, the
[tunnel](https://developers.cloudflare.com/tunnel/) (on all plans) and evidence files. The server runs
the web app, the worker and Postgres. No code changes, and no open ports on the server.

```mermaid
flowchart LR
    B[Browser] --> C[Cloudflare: HTTPS and tunnel]
    subgraph S[One server]
      W[Web] --> P[(Postgres)]
      K[Worker] --> P
    end
    C --> W
    W -->|read| R[(R2: evidence)]
    K -->|write once| R
```

| Option | Monthly cost | Notes |
| --- | --- | --- |
| **One paid server, Cloudflare free** | The server | Recommended. 2 cores and 4 GB is our estimate, not a tested minimum |
| Oracle Always Free server, Cloudflare free | $0 | For a demo. [2 ARM cores, 12 GB](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm), but Oracle may take back idle servers and Assay is mostly idle. Not tried on ARM |
| Google's free `e2-micro` | $0 | [1 GB of memory](https://docs.cloud.google.com/free/docs/free-cloud-features) for everything. Likely too tight |
| Cloudflare Workers Paid with containers | About $15, plus a database | Our estimate: $5 plan and two always-on containers (256 MB and 1 GB) at [these rates](https://developers.cloudflare.com/containers/pricing/) |
| Vercel, Fly.io and Neon, as in [tdd.md](../tdd.md) | More, for less to look after | Neon alone is about $19: its smallest size, always on, at $0.106 an hour per unit |

One server is one point of failure. That is fine for a first customer if backups are tested, and
the pieces can move apart later. This differs from the TDD, so record the decision when it's made.

**Costs outside hosting:** a domain; an AWS KMS key at [$1 a month](https://aws.amazon.com/kms/pricing/),
needed for Google Workspace and Slack; and the model provider's fees.

## Steps

For Ubuntu. The database, build, start and backup commands were run on a development machine; **the
whole sequence has not been run on a server yet**, so try it on a throwaway one first.

### 1. Server

Install Node 24, pnpm 10, Postgres 18 and [Terraform 1.17.3](https://releases.hashicorp.com/terraform/)
(the version fixes are checked with). Create a user called `assay` without admin rights, clone the
repository to `/srv/assay` as that user, and allow only SSH in the firewall. Postgres must listen
on `localhost` only.

### 2. Database

Assay uses two roles. `migrator` owns the tables; `app_user` runs the app and can't switch
row-level security off. In `sudo -u postgres psql`:

```sql
create role migrator login createrole;
\password migrator
create database assay owner migrator;
```

Apply the migrations, which also create `app_user`, then set its password with `\password app_user`:

```sh
pnpm install --frozen-lockfile
MIGRATOR_DATABASE_URL='postgres://migrator:…@localhost:5432/assay' pnpm --filter @assay/db db:migrate
```

If you move to a hosted database, use its direct address, not the pooled one: live updates need a
connection that stays open.

### 3. Evidence storage

In Cloudflare R2, create a private bucket and two
[tokens limited to it](https://developers.cloudflare.com/r2/api/tokens/): **Object Read & Write** for the
worker, **Object Read only** for the web app. Turning R2 on goes through a checkout, even for free use.

### 4. Settings

Copy each `.env.example` and fill it in. Both files hold secrets: `chmod 600`, never commit them.

| Setting | `apps/web/.env.local` | `apps/worker/.env` |
| --- | --- | --- |
| `DATABASE_URL` | as `app_user` | as `app_user` |
| `ASSAY_S3_BUCKET`, `_ENDPOINT`, `_ACCESS_KEY_ID`, `_SECRET_ACCESS_KEY` | read-only token | read and write token |
| `BETTER_AUTH_URL` / `ASSAY_APP_URL` | `https://app.example.com` | the same address |
| `BETTER_AUTH_SECRET` | `openssl rand -base64 48` | |
| `EMAIL_TRANSPORT` and its settings | `smtp` or `resend` ([email](email.md)) | |
| `ASSAY_OPS_EMAILS` | who may open `/ops` | |
| `GITHUB_APP_*` | slug, client, webhook secret | app ID and private key |
| `AI_*` | | model provider |
| `ASSAY_KMS_*`, `ASSAY_GOOGLE_WORKSPACE_*` | only if used | the same |

Leave `ASSAY_E2E`, `ASSAY_AWS_FAKE`, `ASSAY_EVIDENCE_DIR` and `MIGRATOR_DATABASE_URL` out. Production
refuses to start with the fake AWS, a local evidence folder or the file outbox.

AWS checks need an identity for the worker ([aws](aws.md)). Outside AWS that means a stored key, so
give it only the right to assume customer roles, or leave AWS off until the server can use a role.

### 5. Build and run

```sh
pnpm --filter @assay/web build
```

`/etc/systemd/system/assay-web.service`:

```ini
[Unit]
Description=Assay web
After=network-online.target postgresql.service

[Service]
User=assay
WorkingDirectory=/srv/assay/apps/web
Environment=NODE_ENV=production
ExecStart=/srv/assay/apps/web/node_modules/.bin/next start -H 127.0.0.1 -p 3000
Restart=always

[Install]
WantedBy=multi-user.target
```

`assay-worker.service` is the same, except:

```ini
WorkingDirectory=/srv/assay/apps/worker
ExecStart=/srv/assay/apps/worker/node_modules/.bin/tsx --env-file=.env src/index.ts
TimeoutStopSec=120
```

The worker finishes running jobs when told to stop, so give it that time. Then
`sudo systemctl enable --now assay-web assay-worker`.

### 6. Put Cloudflare in front

Create a tunnel in the dashboard under **Networking > Tunnels**, install it on the server with
`sudo cloudflared service install <token>`, and add a published application from
`app.example.com` to `http://localhost:3000`.

- Assay tells browsers to use HTTPS on **every** subdomain for two years
  ([0013](../decisions/0013-security-headers.md)). Make sure they all can first.
- Turn off anything that adds scripts to pages, such as Rocket Loader. Assay's content policy
  refuses them.
- Don't cache pages. Each one carries a value that must be used once.

### 7. Check it

1. `https://app.example.com/api/health` answers `{"status":"ok"}`.
2. Sign in from a real mailbox. Invite a second address and accept.
3. Connect GitHub and run a scan. Results should appear without reloading, which proves live
   updates work through the tunnel.
4. Press **Verify** on the evidence page.
5. Reboot the server and repeat step 1.
6. Check which address the app sees for visitors before relying on any limit per address.

## Backups

Run daily, as `postgres`. `migrator` can't do it: a dump as that role fails with a permission error.

```sh
sudo -u postgres pg_dump -Fc assay > assay-$(date +%F).dump
```

Encrypt the file and store it away from the server, in a bucket whose token the app doesn't have.
Evidence files are in R2, so a full recovery needs both.

**Restore once before the first customer.** The roles must exist first, because a dump doesn't
include them:

```sh
sudo -u postgres createdb -O migrator assay_restore
sudo -u postgres pg_restore -d assay_restore assay-2026-12-25.dump
```

Then compare the last `hash` in `evidence` with the original. In our test all 112 records came back
with the same final hash, and `app_user` still couldn't delete evidence.

## Updating

```sh
git pull --ff-only && pnpm install --frozen-lockfile
MIGRATOR_DATABASE_URL='…' pnpm --filter @assay/db db:migrate
pnpm --filter @assay/web build
sudo systemctl restart assay-worker assay-web
```

Back up first. To go back, check out the previous commit, build and restart. Migrations only go
forward, so write each one to work with the previous version of the app too. Expect a short
interruption: there is one server.

## Before the first customer

- [ ] Restore drill done
- [ ] Error tracking, and an alert when the hourly scan is late. Neither exists yet
- [ ] A new `BETTER_AUTH_SECRET` and database passwords, used nowhere else
- [ ] Terms and a privacy page
- [ ] Server access limited to named people, with security updates automatic

These are in the [v2 scope](../scope-v2.md).
