begin;

create table public.catalog_tier_configs (
  entity text not null check (entity in ('catalog_plan', 'reward_plan')),
  record_id uuid not null,
  tier_columns jsonb not null check (jsonb_typeof(tier_columns) = 'array'),
  tiers jsonb not null check (jsonb_typeof(tiers) = 'array'),
  modal_column_id text not null,
  updated_at timestamptz not null default now(),
  primary key (entity, record_id),
  check (jsonb_array_length(tier_columns) between 1 and 8),
  check (jsonb_array_length(tiers) between 1 and 50)
);
alter table public.catalog_tier_configs enable row level security;
revoke all on public.catalog_tier_configs from public, anon, authenticated;
grant all on public.catalog_tier_configs to service_role;

create or replace function public.admin_catalog_ready()
returns boolean
language sql
stable
set search_path = ''
as $$ select to_regclass('public.catalog_tier_configs') is not null $$;
revoke all on function public.admin_catalog_ready() from public, anon, authenticated;
grant execute on function public.admin_catalog_ready() to service_role;

create or replace function public.save_catalog_tiers(
  p_entity text,
  p_record_id uuid,
  p_tier_config jsonb,
  p_actor_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_record_name text;
  v_column_ids text[];
begin
  if p_entity not in ('catalog_plan', 'reward_plan') then
    raise exception using errcode = '22023', message = 'INVALID_ENTITY';
  end if;
  if not exists (
    select 1 from public.admin_users
    where id = p_actor_id and role in ('master_admin', 'super_admin', 'campaign_admin')
  ) then
    raise exception using errcode = '42501', message = 'CATALOG_ROLE_REQUIRED';
  end if;
  if p_tier_config is null or jsonb_typeof(p_tier_config) <> 'object' or
     jsonb_typeof(p_tier_config->'columns') <> 'array' or
     jsonb_typeof(p_tier_config->'tiers') <> 'array' or
     nullif(p_tier_config->>'modalColumnId', '') is null then
    raise exception using errcode = '22023', message = 'INVALID_TIER_CONFIG';
  end if;
  if jsonb_array_length(p_tier_config->'columns') not between 1 and 8 or
     jsonb_array_length(p_tier_config->'tiers') not between 1 and 50 then
    raise exception using errcode = '22023', message = 'INVALID_TIER_CONFIG';
  end if;

  select array_agg(column_data->>'id')
    into v_column_ids
    from jsonb_array_elements(p_tier_config->'columns') as columns(column_data);
  if cardinality(v_column_ids) <> (
       select count(distinct column_id) from unnest(v_column_ids) as ids(column_id)
     ) or not (p_tier_config->>'modalColumnId' = any(v_column_ids)) then
    raise exception using errcode = '22023', message = 'INVALID_TIER_COLUMNS';
  end if;

  if p_entity = 'catalog_plan' then
    select name into v_record_name from public.catalog_plans where id = p_record_id;
  else
    select name into v_record_name from public.reward_plans where id = p_record_id;
  end if;
  if not found then
    raise exception using errcode = 'P0002', message = 'RECORD_NOT_FOUND';
  end if;

  insert into public.catalog_tier_configs (entity, record_id, tier_columns, tiers, modal_column_id)
  values (
    p_entity,
    p_record_id,
    p_tier_config->'columns',
    p_tier_config->'tiers',
    p_tier_config->>'modalColumnId'
  )
  on conflict (entity, record_id) do update set
    tier_columns = excluded.tier_columns,
    tiers = excluded.tiers,
    modal_column_id = excluded.modal_column_id,
    updated_at = now();

  insert into public.admin_catalog_audit (actor_id, action, entity, entity_id, record_name)
  values (p_actor_id, 'update', p_entity, p_record_id, v_record_name);
end;
$$;
revoke all on function public.save_catalog_tiers(text, uuid, jsonb, uuid) from public, anon, authenticated;
grant execute on function public.save_catalog_tiers(text, uuid, jsonb, uuid) to service_role;

create or replace function public.manage_catalog_record_with_tiers(
  p_action text,
  p_payload jsonb,
  p_actor_id uuid,
  p_tier_config jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_record jsonb;
  v_entity text;
begin
  if p_action not in ('save-catalog-plan', 'save-reward-plan') then
    raise exception using errcode = '22023', message = 'INVALID_ACTION';
  end if;
  v_record := public.manage_catalog_record(p_action, p_payload, p_actor_id);
  v_entity := case when p_action = 'save-catalog-plan' then 'catalog_plan' else 'reward_plan' end;
  perform public.save_catalog_tiers(v_entity, (v_record->>'id')::uuid, p_tier_config, p_actor_id);
  return v_record;
end;
$$;
revoke all on function public.manage_catalog_record_with_tiers(text, jsonb, uuid, jsonb)
  from public, anon, authenticated;
grant execute on function public.manage_catalog_record_with_tiers(text, jsonb, uuid, jsonb)
  to service_role;

commit;
