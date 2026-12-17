-- Webhooks arrive with a provider's id (a GitHub installation id), not an org. This definer
-- function maps it to the one integration that holds it, ids and status only, so the webhook can
-- then work inside withTenant. Same pattern as sweep_targets() (decision 0006).
create or replace function public.integration_by_ref(p_kind text, p_ref text)
returns table (org_id uuid, integration_id uuid, status text)
language sql stable security definer set search_path = public, pg_temp
as $$ select i.org_id, i.id, i.status from integrations i where i.kind = p_kind and i.external_ref = p_ref order by i.created_at $$;
--> statement-breakpoint
revoke all on function public.integration_by_ref(text, text) from public;
--> statement-breakpoint
grant execute on function public.integration_by_ref(text, text) to app_user;
