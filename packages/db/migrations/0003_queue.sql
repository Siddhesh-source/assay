-- Queue storage and the sweep's cross-tenant read (docs/decisions/0006-queue.md). Runs as migrator.

-- pg-boss installs its own tables here as app_user (createSchema: false). The schema is migrator's;
-- app_user may create in it, and still owns nothing in public, so tenant RLS is unaffected.
create schema if not exists pgboss;
--> statement-breakpoint
grant usage, create on schema pgboss to app_user;
--> statement-breakpoint

-- The hourly sweep needs every active integration in every org: ids and kind only, nothing else.
drop policy if exists migrator_lookup on public.integrations;
--> statement-breakpoint
create policy migrator_lookup on public.integrations for select to migrator using (true);
--> statement-breakpoint
create or replace function public.sweep_targets()
returns table (org_id uuid, integration_id uuid, kind text)
language sql stable security definer set search_path = public, pg_temp
as $$ select i.org_id, i.id, i.kind from integrations i where i.status = 'active' order by i.org_id, i.id $$;
--> statement-breakpoint
revoke all on function public.sweep_targets() from public;
--> statement-breakpoint
grant execute on function public.sweep_targets() to app_user;
