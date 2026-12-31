begin;

alter function public.manage_catalog_lifecycle(text, uuid, uuid, boolean, uuid)
  rename to manage_catalog_lifecycle_internal;
revoke all on function public.manage_catalog_lifecycle_internal(text, uuid, uuid, boolean, uuid)
  from public, anon, authenticated, service_role;

create function public.manage_catalog_lifecycle(
  p_action text,
  p_record_id uuid,
  p_actor_id uuid,
  p_is_active boolean default null,
  p_category_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_action in ('delete-catalog-plan', 'delete-payer') and not exists (
    select 1 from public.admin_users
    where id = p_actor_id and role = 'master_admin'
  ) then
    raise exception using errcode = '42501', message = 'MASTER_ADMIN_REQUIRED';
  end if;
  return public.manage_catalog_lifecycle_internal(
    p_action, p_record_id, p_actor_id, p_is_active, p_category_id
  );
end;
$$;
revoke all on function public.manage_catalog_lifecycle(text, uuid, uuid, boolean, uuid)
  from public, anon, authenticated;
grant execute on function public.manage_catalog_lifecycle(text, uuid, uuid, boolean, uuid)
  to service_role;

create or replace function public.admin_catalog_ready()
returns boolean
language sql
stable
set search_path = ''
as $$
  select to_regclass('public.catalog_tier_configs') is not null
    and exists (
      select 1 from information_schema.columns
      where table_schema = 'public'
        and table_name = 'catalog_plans'
        and column_name = 'is_active'
    )
    and to_regprocedure('public.manage_catalog_lifecycle_internal(text,uuid,uuid,boolean,uuid)') is not null
$$;

commit;
