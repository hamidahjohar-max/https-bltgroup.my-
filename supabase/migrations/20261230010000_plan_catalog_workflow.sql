begin;

alter table public.catalog_plans
  add column is_active boolean not null default true;

create or replace function public.require_catalog_plan_start_date()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.starts_on is null then
    raise exception using errcode = '22023', message = 'START_DATE_REQUIRED';
  end if;
  return new;
end;
$$;
revoke all on function public.require_catalog_plan_start_date() from public, anon, authenticated;

create trigger catalog_plan_start_date_required
  before insert or update of starts_on on public.catalog_plans
  for each row execute function public.require_catalog_plan_start_date();

alter table public.admin_catalog_audit
  drop constraint admin_catalog_audit_action_check;
alter table public.admin_catalog_audit
  add constraint admin_catalog_audit_action_check
  check (action in ('create', 'update', 'delete', 'status'));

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
$$;
revoke all on function public.admin_catalog_ready() from public, anon, authenticated;
grant execute on function public.admin_catalog_ready() to service_role;

create or replace function public.manage_catalog_lifecycle(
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
declare
  v_name text;
begin
  if not exists (
    select 1 from public.admin_users
    where id = p_actor_id and role in ('master_admin', 'super_admin', 'campaign_admin')
  ) then
    raise exception using errcode = '42501', message = 'CATALOG_ROLE_REQUIRED';
  end if;

  if p_action = 'set-catalog-plan-status' then
    if p_is_active is null then
      raise exception using errcode = '22023', message = 'INVALID_PLAN_STATUS';
    end if;
    update public.catalog_plans
      set is_active = p_is_active, updated_at = now()
      where id = p_record_id
      returning name into v_name;
    if not found then
      raise exception using errcode = 'P0002', message = 'RECORD_NOT_FOUND';
    end if;
    insert into public.admin_catalog_audit (actor_id, action, entity, entity_id, record_name)
      values (p_actor_id, 'status', 'catalog_plan', p_record_id, v_name);
    return jsonb_build_object('id', p_record_id);
  end if;

  if p_action = 'set-catalog-plan-category' then
    if p_category_id is null then
      raise exception using errcode = '22023', message = 'INVALID_PLAN_CATEGORY';
    end if;
    update public.catalog_plans
      set payer_id = p_category_id, updated_at = now()
      where id = p_record_id
      returning name into v_name;
    if not found then
      raise exception using errcode = 'P0002', message = 'RECORD_NOT_FOUND';
    end if;
    insert into public.admin_catalog_audit (actor_id, action, entity, entity_id, record_name)
      values (p_actor_id, 'update', 'catalog_plan', p_record_id, v_name);
    return jsonb_build_object('id', p_record_id);
  end if;

  if p_action = 'delete-catalog-plan' then
    select name into v_name from public.catalog_plans where id = p_record_id for update;
    if not found then
      raise exception using errcode = 'P0002', message = 'RECORD_NOT_FOUND';
    end if;
    if exists (
      select 1 from public.reward_plan_catalog_plans where catalog_plan_id = p_record_id
    ) then
      raise exception using errcode = '23503', message = 'PLAN_LINKED_TO_CAMPAIGN';
    end if;
    delete from public.catalog_tier_configs
      where entity = 'catalog_plan' and record_id = p_record_id;
    delete from public.catalog_plans where id = p_record_id;
    insert into public.admin_catalog_audit (actor_id, action, entity, entity_id, record_name)
      values (p_actor_id, 'delete', 'catalog_plan', p_record_id, v_name);
    return jsonb_build_object('id', p_record_id);
  end if;

  if p_action = 'delete-payer' then
    select name into v_name from public.catalog_payers where id = p_record_id for update;
    if not found then
      raise exception using errcode = 'P0002', message = 'RECORD_NOT_FOUND';
    end if;
    if exists (select 1 from public.catalog_plans where payer_id = p_record_id)
       or exists (select 1 from public.reward_plans where payer_id = p_record_id) then
      raise exception using errcode = '23503', message = 'CATEGORY_IN_USE';
    end if;
    delete from public.catalog_payers where id = p_record_id;
    insert into public.admin_catalog_audit (actor_id, action, entity, entity_id, record_name)
      values (p_actor_id, 'delete', 'payer', p_record_id, v_name);
    return jsonb_build_object('id', p_record_id);
  end if;

  raise exception using errcode = '22023', message = 'UNKNOWN_ACTION';
end;
$$;
revoke all on function public.manage_catalog_lifecycle(text, uuid, uuid, boolean, uuid)
  from public, anon, authenticated;
grant execute on function public.manage_catalog_lifecycle(text, uuid, uuid, boolean, uuid)
  to service_role;

commit;
