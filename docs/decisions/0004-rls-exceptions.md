# 0004: The two exceptions to "everything goes through withTenant"

Date: 2026-12-17 · Status: accepted · Ticket: T3

RLS covers every table with `org_id`, including `memberships` and `invites`.
Two reads must cross tenants, and Better Auth needs a pool. Both exceptions
are narrow and named here so a reviewer can find them.

1. **Definer functions** in `0002_rls.sql`: `user_orgs(user_id)` lists the orgs a
   signed-in user belongs to; `invite_org_id(token_hash)` finds an invite's org
   from the sha256 of its token. They run as `migrator`, read-only, through a
   `migrator_lookup` select policy on those two tables only. `app_user` may
   execute them but never holds `migrator`.
2. **One file may import `@assay/db/client`**: `packages/auth/src/server.ts`, for
   Better Auth's tables (users, sessions, accounts, verifications), which have no
   `org_id`. Its pool connects as `app_user`, so RLS still applies: tenant tables
   read as empty through it.

`orgs` has no `org_id` and no RLS; app code reads it by slug before it knows the
tenant. Membership is always checked inside `withTenant` afterwards.

**Since T5:** a third definer function, `sweep_targets()`, lists active
integrations for the hourly sweep. See 0006.
