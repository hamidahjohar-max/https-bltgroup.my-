begin;

alter table public.catalog_plans
  add column plan_code text check (
    plan_code is null or (
      length(btrim(plan_code)) between 1 and 30
      and plan_code = upper(btrim(plan_code))
      and plan_code ~ '^[A-Z0-9]+-[0-9]{2,}$'
    )
  );

create unique index catalog_plans_plan_code_unique
  on public.catalog_plans (upper(btrim(plan_code)))
  where plan_code is not null;

create function public.require_rbo_plan_code_payer()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.plan_code is not null and not exists (
    select 1 from public.catalog_payers payer
    where payer.id = new.payer_id and lower(btrim(payer.name)) = 'rbo'
  ) then
    raise exception using errcode = '22023', message = 'PLAN_CODE_REQUIRES_RBO_PAYER';
  end if;
  return new;
end;
$$;
revoke all on function public.require_rbo_plan_code_payer() from public, anon, authenticated;
create trigger catalog_plan_code_requires_rbo_payer
  before insert or update of payer_id, plan_code on public.catalog_plans
  for each row execute function public.require_rbo_plan_code_payer();

with code_map(plan_code, name) as (
  values
    ('RBO-01', 'GLOWING SNOW 1'),
    ('RBO-02', 'GLOWING SNOW 2'),
    ('RBO-03', 'SENYUMAN SYAWAL'),
    ('RBO-04', 'SAAT GEMILANG'),
    ('RBO-05', 'MASTERPIECE RBO1'),
    ('RBO-06', 'MASTERPIECE RBO2'),
    ('RBO-07', 'MASTERPIECE RBO3'),
    ('RBO-08', 'MASTERPIECE RBO3V2'),
    ('RBO-09', 'MASTERPIECE RBO4'),
    ('RBO-10', 'MASTERPIECE RBO4V2'),
    ('RBO-11', 'MASTERPIECE RBO4V2ii'),
    ('RBO-12', 'RBO FINAL TOUCH 1'),
    ('RBO-13', 'RBO FINAL TOUCH 2'),
    ('RBO-14', 'RBO FINAL TOUCH 3'),
    ('RBO-15', 'RBO FINAL TOUCH 4'),
    ('RBO-16', 'RBO FINAL TOUCH 4V2'),
    ('RBO-17', 'INSPIRING RBO'),
    ('RBO-18', 'INSPIRING RBO - BIDING'),
    ('RBO-19', 'BIDING RBO V2'),
    ('RBO-20', 'INVESTMENT RBO OFFSHORE (OSB)'),
    ('RBO-21', 'PLAN BANTUAN MEI 2023'),
    ('RBO-22', 'FINAL JUNE 2023'),
    ('RBO-23', 'FINAL DESTINY'),
    ('RBO-24', 'FINAL DESTINY 2'),
    ('RBO-25', 'RBO WARRIOR'),
    ('RBO-26', 'RBO WARRIOR 2'),
    ('RBO-27', 'RBO THE LAST WARRIOR'),
    ('RBO-28', 'RBO THE LAST WARRIOR FINAL'),
    ('RBO-29', 'RBO EXCLUSIVE'),
    ('RBO-30', 'KING RBO'),
    ('RBO-31', 'KING RBO 2'),
    ('RBO-32', 'KING RBO 3'),
    ('RBO-33', 'FINAL KING RBO'),
    ('RBO-34', 'RBO LAST JOURNEY'),
    ('RBO-35', '2T RBO BILLION'),
    ('RBO-36', 'WHISPERS OF DESTINY'),
    ('RBO-37', 'TRIO BONANZA RBO'),
    ('RBO-38', 'TRIO BONANZA RBO V2'),
    ('RBO-39', 'BONANZA RAYA'),
    ('RBO-40', 'BONANZA RAYA 2'),
    ('RBO-41', 'PLAN BANTUAN KHAS APRIL RBO'),
    ('RBO-42', 'PLAN BANTUAN KHAS MEI RBO'),
    ('RBO-43', 'FINAL MISSION RBO'),
    ('RBO-44', 'PORTION RAHMAH RBO'),
    ('RBO-45', 'PORTION RAHMAH RBO 2'),
    ('RBO-46', 'FINAL MOMENT'),
    ('RBO-47', 'PESONA SEPTEMBER'),
    ('RBO-48', 'FINAL LAP RBO'),
    ('RBO-49', 'KLCC UPFRONT RBO'),
    ('RBO-50', 'KLCC DI HATI'),
    ('RBO-51', 'KLCC 72H'),
    ('RBO-52', 'HATI KE HATI'),
    ('RBO-53', 'RBO SI'),
    ('RBO-54', 'PORTION RAHMAH RBO 3'),
    ('RBO-55', 'RBO SI 2'),
    ('RBO-56', 'SAMPUL RAYA RBO'),
    ('RBO-57', 'CRUCIAL RBO'),
    ('RBO-58', 'CRUCIAL 2 RBO'),
    ('RBO-59', 'ELITE SUCCESS'),
    ('RBO-60', 'ELITE SUCCESS 2'),
    ('RBO-61', 'JENTAYU MERDEKA'),
    ('RBO-62', 'RBO SE'),
    ('RBO-63', 'RBO SE 2'),
    ('RBO-64', 'RBO SE EZ'),
    ('RBO-65', 'RBO SE EZ 2'),
    ('RBO-66', 'RBO SE EZ 3'),
    ('RBO-67', 'PORTION RBO'),
    ('RBO-68', 'EXIT POINT RBO'),
    ('RBO-69', 'ONE-OFF RBO'),
    ('RBO-70', 'ONE-OFF RBO PLUS')
)
update public.catalog_plans plan
set plan_code = code_map.plan_code,
    updated_at = now()
from code_map
join public.catalog_payers payer on lower(btrim(payer.name)) = 'rbo'
where plan.payer_id = payer.id
  and lower(btrim(plan.name)) = lower(btrim(code_map.name));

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
  v_plan_code text;
begin
  if p_action not in ('save-catalog-plan', 'save-reward-plan') then
    raise exception using errcode = '22023', message = 'INVALID_ACTION';
  end if;
  if p_action = 'save-catalog-plan' and p_payload ? 'planCode' then
    v_plan_code := nullif(upper(btrim(p_payload->>'planCode')), '');
    if v_plan_code is not null and (
      length(v_plan_code) > 30 or v_plan_code !~ '^[A-Z0-9]+-[0-9]{2,}$'
    ) then
      raise exception using errcode = '22023', message = 'INVALID_PLAN_CODE';
    end if;
    if v_plan_code is null and nullif(p_payload->>'id', '') is not null then
      update public.catalog_plans
        set plan_code = null
        where id = (p_payload->>'id')::uuid;
    end if;
  end if;

  v_record := public.manage_catalog_record(p_action, p_payload, p_actor_id);
  v_entity := case when p_action = 'save-catalog-plan' then 'catalog_plan' else 'reward_plan' end;
  if p_action = 'save-catalog-plan' and p_payload ? 'planCode' then
    update public.catalog_plans
      set plan_code = v_plan_code, updated_at = now()
      where id = (v_record->>'id')::uuid;
  end if;
  perform public.save_catalog_tiers(v_entity, (v_record->>'id')::uuid, p_tier_config, p_actor_id);
  return v_record;
end;
$$;
revoke all on function public.manage_catalog_record_with_tiers(text, jsonb, uuid, jsonb)
  from public, anon, authenticated;
grant execute on function public.manage_catalog_record_with_tiers(text, jsonb, uuid, jsonb)
  to service_role;

commit;
