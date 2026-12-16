-- Row-level security (docs/tdd.md "Data model and row-level security").
-- Runs as migrator, which owns every table. Safe to re-run: after adding tables
-- with org_id, re-run this file and they get the same policy.

-- The app's role: may log in, no BYPASSRLS, never owns tables. Its password is set outside migrations.
do $$
begin
  if not exists (select from pg_roles where rolname = 'app_user') then
    create role app_user login;
  end if;
end $$;
--> statement-breakpoint

-- Every table with org_id: RLS on, forced for the owner too, one tenant_isolation policy.
-- nullif: with no tenant set the setting is null or '' (after an earlier transaction), so rows are hidden, never an error.
do $$
declare
  t text;
begin
  for t in
    select c.table_name
    from information_schema.columns c
    join information_schema.tables tb using (table_schema, table_name)
    where c.table_schema = 'public' and c.column_name = 'org_id' and tb.table_type = 'BASE TABLE'
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('drop policy if exists tenant_isolation on public.%I', t);
    execute format(
      'create policy tenant_isolation on public.%I
         using (org_id = nullif(current_setting(''app.org_id'', true), '''')::uuid)
         with check (org_id = nullif(current_setting(''app.org_id'', true), '''')::uuid)',
      t);
  end loop;
end $$;
--> statement-breakpoint

-- The only two cross-tenant reads, each keyed by something the server already verified
-- (the signed-in user's id; the sha256 of an invite token). They run as migrator, read-only.
drop policy if exists migrator_lookup on public.memberships;
--> statement-breakpoint
create policy migrator_lookup on public.memberships for select to migrator using (true);
--> statement-breakpoint
drop policy if exists migrator_lookup on public.invites;
--> statement-breakpoint
create policy migrator_lookup on public.invites for select to migrator using (true);
--> statement-breakpoint

create or replace function public.user_orgs(p_user_id uuid)
returns table (org_id uuid, role text, access_expires_at timestamptz)
language sql stable security definer set search_path = public, pg_temp
as $$ select m.org_id, m.role, m.access_expires_at from memberships m where m.user_id = p_user_id $$;
--> statement-breakpoint
create or replace function public.invite_org_id(p_token_hash bytea)
returns uuid
language sql stable security definer set search_path = public, pg_temp
as $$ select i.org_id from invites i where i.token_hash = p_token_hash $$;
--> statement-breakpoint
revoke all on function public.user_orgs(uuid), public.invite_org_id(bytea) from public;
--> statement-breakpoint
grant execute on function public.user_orgs(uuid), public.invite_org_id(bytea) to app_user;
--> statement-breakpoint

grant usage on schema public to app_user;
--> statement-breakpoint
grant select, insert, update, delete on all tables in schema public to app_user;
--> statement-breakpoint

-- Last, so no grant above can undo it: the ledger, audit log and chain heads are append-only.
revoke update, delete, truncate on public.evidence, public.audit_log, public.chain_heads from app_user;
