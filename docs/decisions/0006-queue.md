# 0006: Queue storage and the sweep's cross-tenant read

Date: 2026-12-17 · Status: accepted · Ticket: T5

**Queue storage.** pg-boss runs on the main Postgres in its own `pgboss` schema.
Migration `0003_queue.sql` creates the schema as `migrator` and grants `app_user`
`usage, create` on it, so pg-boss installs its tables there with
`createSchema: false`. `app_user` still owns nothing in `public`, so tenant RLS
is unchanged. Web and worker share one `DATABASE_URL`. Only the worker runs
pg-boss's migrations, cron and maintenance; the web app only sends and reads.
Job payloads carry ids only (`orgId`, `integrationId`, …), never customer data
or secrets, and are Zod-validated on send and on receive.

**Sweep read.** The hourly sweep needs every active integration across orgs.
`sweep_targets()` is a security-definer function returning only
`(org_id, integration_id, kind)` for `active` integrations, read through a
`migrator_lookup` select policy on `integrations` (the pattern from 0004).
`listSweepTargets()` in `packages/db` is its only caller. Each job then works
inside `withTenant(job.orgId, …)`.

**Alternatives rejected.** A BYPASSRLS worker login would let one compromised
process read every tenant's data. A separate queue login is a stricter split
but doubles database credentials in both processes for no data gain, since
job tables hold no tenant data.
