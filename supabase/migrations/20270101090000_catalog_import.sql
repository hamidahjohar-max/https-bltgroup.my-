begin;

create function public.admin_catalog_import_ready()
returns boolean
language sql
stable
set search_path = ''
as $$ select true $$;
revoke all on function public.admin_catalog_import_ready() from public, anon, authenticated;
grant execute on function public.admin_catalog_import_ready() to service_role;

create function public.import_catalog_plan(
  p_payload jsonb,
  p_actor_id uuid,
  p_tier_config jsonb,
  p_is_active boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_record jsonb;
begin
  if p_payload ? 'id' or p_is_active is null then
    raise exception using errcode = '22023', message = 'INVALID_IMPORT';
  end if;
  if not exists (
    select 1 from public.admin_users
    where id = p_actor_id and role in ('master_admin', 'super_admin', 'campaign_admin')
  ) then
    raise exception using errcode = '42501', message = 'CATALOG_ROLE_REQUIRED';
  end if;
  v_record := public.manage_catalog_record_with_tiers(
    'save-catalog-plan', p_payload, p_actor_id, p_tier_config
  );
  if not p_is_active then
    perform public.manage_catalog_lifecycle(
      'set-catalog-plan-status', (v_record->>'id')::uuid, p_actor_id, false, null
    );
  end if;
  return v_record;
end;
$$;
revoke all on function public.import_catalog_plan(jsonb, uuid, jsonb, boolean)
  from public, anon, authenticated;
grant execute on function public.import_catalog_plan(jsonb, uuid, jsonb, boolean)
  to service_role;

commit;
