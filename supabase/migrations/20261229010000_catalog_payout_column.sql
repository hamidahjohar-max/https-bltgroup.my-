begin;

alter table public.catalog_tier_configs add column payout_column_id text;

alter function public.save_catalog_tiers(text, uuid, jsonb, uuid)
  rename to save_catalog_tiers_without_payout;

create function public.save_catalog_tiers(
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
  v_payout_column_id text;
begin
  if p_tier_config ? 'payoutColumnId' then
    if jsonb_typeof(p_tier_config->'payoutColumnId') not in ('string', 'null') then
      raise exception using errcode = '22023', message = 'INVALID_PAYOUT_COLUMN';
    end if;
    v_payout_column_id := p_tier_config->>'payoutColumnId';
    if v_payout_column_id is not null and not exists (
      select 1 from jsonb_array_elements(p_tier_config->'columns') as col(value)
      where value->>'id' = v_payout_column_id
    ) then
      raise exception using errcode = '22023', message = 'INVALID_PAYOUT_COLUMN';
    end if;
  end if;

  perform public.save_catalog_tiers_without_payout(p_entity, p_record_id, p_tier_config, p_actor_id);
  if p_tier_config ? 'payoutColumnId' then
    update public.catalog_tier_configs set payout_column_id = v_payout_column_id
      where entity = p_entity and record_id = p_record_id;
  elsif exists (
    select 1 from public.catalog_tier_configs config
    where config.entity = p_entity and config.record_id = p_record_id
      and config.payout_column_id is not null
      and not exists (
        select 1 from jsonb_array_elements(config.tier_columns) as col(value)
        where value->>'id' = config.payout_column_id
      )
  ) then
    raise exception using errcode = '22023', message = 'INVALID_PAYOUT_COLUMN';
  end if;
end;
$$;
revoke all on function public.save_catalog_tiers(text, uuid, jsonb, uuid)
  from public, anon, authenticated;
grant execute on function public.save_catalog_tiers(text, uuid, jsonb, uuid) to service_role;

create or replace function public.manage_catalog_record_with_tiers(
  p_action text, p_payload jsonb, p_actor_id uuid, p_tier_config jsonb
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

commit;
