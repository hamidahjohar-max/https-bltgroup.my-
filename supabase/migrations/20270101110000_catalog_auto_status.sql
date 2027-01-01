begin;

alter table public.reward_plans
  add column if not exists is_active boolean not null default true;

create or replace function public.admin_catalog_auto_status_ready()
returns boolean
language sql
stable
set search_path = ''
as $$ select true $$;
revoke all on function public.admin_catalog_auto_status_ready() from public, anon, authenticated;
grant execute on function public.admin_catalog_auto_status_ready() to service_role;

create or replace function public.manage_catalog_lifecycle(
  p_action text, p_record_id uuid, p_actor_id uuid,
  p_is_active boolean default null, p_category_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
begin
  if p_action in ('delete-catalog-plan', 'delete-payer', 'delete-reward-plan')
     and not exists (
       select 1 from public.admin_users
       where id = p_actor_id and role in ('master_admin', 'super_admin')
     ) then
    raise exception using errcode = '42501', message = 'DELETE_ROLE_REQUIRED';
  end if;

  if p_action = 'set-reward-plan-status' then
    if not exists (
      select 1 from public.admin_users
      where id = p_actor_id and role in ('master_admin', 'super_admin', 'campaign_admin')
    ) then
      raise exception using errcode = '42501', message = 'CATALOG_ROLE_REQUIRED';
    end if;
    if p_is_active is null then
      raise exception using errcode = '22023', message = 'INVALID_REWARD_STATUS';
    end if;
    update public.reward_plans
      set is_active = p_is_active, updated_at = now()
      where id = p_record_id returning name into v_name;
    if not found then
      raise exception using errcode = 'P0002', message = 'RECORD_NOT_FOUND';
    end if;
    insert into public.admin_catalog_audit (actor_id, action, entity, entity_id, record_name)
      values (p_actor_id, 'status', 'reward_plan', p_record_id, v_name);
    return jsonb_build_object('id', p_record_id);
  end if;

  if p_action = 'delete-reward-plan' then
    select name into v_name from public.reward_plans where id = p_record_id for update;
    if not found then
      raise exception using errcode = 'P0002', message = 'RECORD_NOT_FOUND';
    end if;
    delete from public.catalog_tier_configs
      where entity = 'reward_plan' and record_id = p_record_id;
    delete from public.reward_plans where id = p_record_id;
    insert into public.admin_catalog_audit (actor_id, action, entity, entity_id, record_name)
      values (p_actor_id, 'delete', 'reward_plan', p_record_id, v_name);
    return jsonb_build_object('id', p_record_id);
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

create or replace function public.import_reward_plan(
  p_payload jsonb, p_actor_id uuid, p_tier_config jsonb, p_is_active boolean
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
    'save-reward-plan', p_payload, p_actor_id, p_tier_config
  );
  if not p_is_active then
    perform public.manage_catalog_lifecycle(
      'set-reward-plan-status', (v_record->>'id')::uuid, p_actor_id, false, null
    );
  end if;
  return v_record;
end;
$$;
revoke all on function public.import_reward_plan(jsonb, uuid, jsonb, boolean)
  from public, anon, authenticated;
grant execute on function public.import_reward_plan(jsonb, uuid, jsonb, boolean)
  to service_role;

commit;
