# Local development database

Postgres 18 on port **54329**, database `assay_dev`. The app connects as
`app_user`; migrations run as `migrator`. Tests use other, throwaway databases.

## Start and stop

On the owner's Windows machine the data is in `D:\dev-cache\assay-pg`. It isn't a
Windows service, so start it after a reboot:

```
& "C:\Program Files\PostgreSQL\18\bin\pg_ctl.exe" -D D:\dev-cache\assay-pg -l D:\dev-cache\assay-pg.log -w start
```

Use `stop` in place of `-l … -w start` to stop it. The other Postgres on that
machine (the `postgresql-x64-18` service, port 5433) isn't Assay's.

## Apply migrations

Run this after pulling. It only applies what is missing. In PowerShell:

```
$env:MIGRATOR_DATABASE_URL = "postgres://migrator@localhost:54329/assay_dev"
pnpm --filter @assay/db db:migrate
```

## Demo data

```
pnpm seed:demo you@example.com
```

Use the email you sign in with. This creates **/northwind-demo**: two weeks of
evidence, findings, policies, a questionnaire and a trust page, all made up. Set
`ASSAY_EVIDENCE_DIR=.evidence/dev` in `apps/web/.env.local` so the web app can open
the evidence.

- It only runs against a database on this machine.
- It can't be undone: evidence is append-only. Start over with a new database.
- Its AWS account isn't real, so it shows as needing attention and never syncs.
- Explanations and questionnaire answers need the `AI_*` settings.

## A new machine

1. Create a cluster with `initdb`, set `port = 54329` and start it.
2. As the superuser: `create role migrator login createrole;` then
   `create database assay_dev owner migrator;`
3. Apply migrations, then `alter role app_user login;` as the superuser.
